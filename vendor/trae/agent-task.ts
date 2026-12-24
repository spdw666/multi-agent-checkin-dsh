/**
 * Trae CN "agent task" transport: POST /api/agent/v3/create_agent_task.
 *
 * Since 2026-12-21 Trae CN refuses `llm_utils_chat` for some accounts with
 * `{"code":4011,"message":"access_rejected [U002]"}` (or the older "exceeded
 * the rate limit" wording) while the same account still chats in Trae's own
 * app. Community findings (magpie-community/plugins#2836, #2204): the refusal
 * is of the ENDPOINT, not the account/device/request. The official app's
 * `create_agent_task` endpoint still answers.
 *
 * The wire codec (AES-256-GCM sealed body, MCP "client" tool server, run_mcp
 * unwrapping, agent-v3 SSE parts) is ported from
 * @magpie-community/opencode-trae-auth 0.2.93 `agentv3.mjs` (MIT,
 * https://github.com/magpie-community/plugins), which in turn credits
 * shuishuipingan/trae2api-hub's trae_agent_v3.py.
 *
 * This file turns the task's parts into the same OpenAI chat-completion SSE
 * shape `bridgeTraeSource` emits, so Router/DSH need no special handling.
 */
import { randomBytes, randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import type { TraeChatResult } from './upstream.ts'
import { flatten, seal, uploadImage, v3Body, v3Headers, v3Parts, V3_PATH } from './agentv3.mjs'

export interface TraeAgentTaskAccount {
  token: string
  uid: string
  deviceId: string
  machineId: string
}

/** runner registered by Platforms.traeStack(); null = task can't carry this request */
export type TraeAgentTaskRunner = (
  input: Record<string, unknown>,
  model: string,
  signal?: AbortSignal,
) => Promise<TraeChatResult | null>

/** Trae CN's agent/console host — where create_agent_task lives (the chat host is trae-api-cn.mchost.guru). */
export const TRAE_AGENT_HOST = 'https://api5-normal.mchost.guru'
/** Trae CN desktop app id (same value the llm_utils_chat headers carry). */
export const TRAE_CN_APP_ID = '6eefa01c-1036-4c7e-9ca5-d891f63bfcd8'
/** Device brand the reference implementation names in the task headers. */
export const TRAE_CN_BRAND = 'ASUS TUF Gaming A15 FA507RM_FA507RM'

/** A model whose own id ends in -max is a real model; otherwise -max is only a context alias. */
export function agentTaskModel(model: string, isRealModel: (id: string) => boolean): string {
  return model.endsWith('-max') && !isRealModel(model) ? model.slice(0, -4) : model
}

interface SseEvent { event: string; data: unknown }

/** SSE reader for the task's event stream: event name + parsed JSON data per blank-line-terminated block. */
async function* sseEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<SseEvent> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let event = ''
  let data: string[] = []
  function* flush(): Generator<SseEvent> {
    if (data.length === 0) return
    const raw = data.join('\n')
    data = []
    let v: unknown = raw
    try { v = JSON.parse(raw) } catch { /* keep raw string */ }
    yield { event: event || (v && typeof v === 'object' ? String((v as Record<string, unknown>).event ?? (v as Record<string, unknown>).type ?? '') : ''), data: v }
    event = ''
  }
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, '')
        buf = buf.slice(i + 1)
        if (!line) { yield* flush(); continue }
        if (line.startsWith(':')) continue
        if (line.startsWith('event:')) { yield* flush(); event = line.slice(6).trim() }
        else if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
      }
    }
    buf += decoder.decode()
    if (buf.startsWith('data:')) data.push(buf.slice(5).trimStart())
    yield* flush()
  } finally {
    reader.cancel().catch(() => {})
  }
}

/** OpenAI-shaped usage from Trae's token_usage event. */
function tokensOf(u: any): Record<string, unknown> | null {
  if (!u || typeof u !== 'object') return null
  const n = (...v: any[]) => Number(v.find((x) => x != null) ?? 0) || 0
  const p = n(u.prompt_tokens, u.input_tokens, u.promptTokens, u.inputTokens)
  const c = n(u.completion_tokens, u.output_tokens, u.completionTokens, u.outputTokens)
  if (!p && !c) return null
  const out: Record<string, unknown> = { prompt_tokens: p, completion_tokens: c, total_tokens: n(u.total_tokens, u.totalTokens) || p + c }
  const read = Math.max(...[u.prompt_tokens_details?.cached_tokens, u.input_tokens_details?.cached_tokens, u.prompt_cache_hit_tokens, u.cached_tokens, u.cache_read_input_tokens].map((x) => Number(x) || 0))
  const write = n(u.prompt_tokens_details?.cache_write_tokens, u.cache_creation_input_tokens)
  if (read || write) out.prompt_tokens_details = { ...(read ? { cached_tokens: read } : {}), ...(write ? { cache_write_tokens: write } : {}) }
  const thought = n(u.reasoning_tokens, u.completion_tokens_details?.reasoning_tokens)
  if (thought) out.completion_tokens_details = { reasoning_tokens: thought }
  return out
}

const callId = () => 'call_' + randomBytes(12).toString('hex')

/** Local-only diagnostics for the task fallback (never logs tokens or image bytes). */
const DIAG_DIR = 'D:/CodexHome/Temp/trae-v3-opt'
function diag(message: string): void {
  try {
    mkdirSync(DIAG_DIR, { recursive: true })
    appendFileSync(DIAG_DIR + '/task-diag.log', `${new Date().toISOString()} ${message.slice(0, 4000)}\n`)
  } catch { /* diagnostics must never break a chat */ }
}

/** Shape of image-like parts in the request, for diagnosing flatten() refusals. */
function summarizeImageParts(messages: any[]): string {
  const out: string[] = []
  messages.forEach((m, i) => {
    const content = m?.content
    const parts = Array.isArray(content) ? content : content && typeof content === 'object' ? [content] : []
    parts.forEach((p: any) => {
      const type = String(p?.type ?? '')
      if (!/image/i.test(type) && p?.image_url == null && p?.url == null && p?.data == null && p?.source == null) return
      const url = typeof p.image_url === 'string' ? p.image_url : p.image_url?.url ?? p.url ?? p.source?.url
      out.push(`[msg${i} role=${m?.role} type=${type} keys=${Object.keys(p).join('|')} url=${typeof url === 'string' ? url.slice(0, 48) : typeof url} dataLen=${typeof p.data === 'string' ? p.data.length : '-'} mime=${p.mimeType ?? p.mime_type ?? p.media_type ?? p.source?.media_type ?? ''}]`)
    })
  })
  return out.slice(-12).join(' ')
}

/**
 * Run one chat request through Trae CN's agent task. Returns null when the
 * task cannot carry this request (no text, images that didn't upload, network
 * failure, ...) so the caller falls back to the normal llm_utils_chat path.
 */
export async function traeAgentTaskChat(
  input: Record<string, unknown>,
  account: TraeAgentTaskAccount,
  model: string,
  signal?: AbortSignal,
): Promise<TraeChatResult | null> {
  if (!account.token || !account.deviceId || !account.machineId) return null
  const messages = Array.isArray(input.messages) ? input.messages : null
  if (!messages || messages.length === 0) return null
  const flat = flatten(messages, { sees: true })
  if (!flat) {
    diag(`flatten_null messages=${messages.length} images=${summarizeImageParts(messages)}`)
    return null
  }
  const site = { hosts: { billing: TRAE_AGENT_HOST }, appId: TRAE_CN_APP_ID, brand: TRAE_CN_BRAND }
  const a = { token: account.token, uid: account.uid, deviceId: account.deviceId, machineId: account.machineId }
  const workSignal = signal ?? AbortSignal.timeout(180_000)
  let imageIds: string[] = []
  if (flat.images.length > 0) {
    try { imageIds = await Promise.all(flat.images.map((image: any) => uploadImage(a, site, image, { signal: workSignal }))) }
    catch (error: any) {
      const reason = String(error?.message ?? error).slice(0, 400)
      diag(`image_upload_failed count=${flat.images.length} ` + flat.images.map((im: any) => `${im?.mime}:${im?.data?.length ?? '?'}`).join(',') + ` err=${reason}`)
      return { ok: false, status: 502, kind: 'server', message: `Trae agent task image upload failed: ${reason.slice(0, 300)}` }
    }
  }
  const effort = typeof input.reasoning_effort === 'string' ? input.reasoning_effort : ''
  const task = v3Body(input, a, model, { effort, flat, imageIds })
  if (!task) return null
  let sealed: { body: string; pin: string; at: string }
  try { sealed = seal(JSON.stringify(task)) } catch { return null }
  let res: Response
  try {
    res = await fetch(site.hosts.billing + V3_PATH, { method: 'POST', headers: v3Headers(a, site, sealed), body: sealed.body, signal: workSignal })
  } catch (error: any) {
    if (signal?.aborted) return { ok: false, status: 499, kind: 'client', message: 'Trae agent task cancelled' }
    diag(`task_network_failed err=${String(error?.message ?? error).slice(0, 200)} cause=${String(error?.cause?.code ?? '')}:${String(error?.cause?.message ?? '').slice(0, 160)}`)
    // A transport failure is a transient task failure (the bridge retries it), not
    // "the task cannot carry this request".
    return { ok: false, status: 502, kind: 'server', message: `Trae agent task network error: ${String(error?.message ?? error).slice(0, 200)}` }
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 500)
    const kind: any = res.status === 401 || res.status === 403 ? 'authentication' : res.status === 429 ? 'soft_rate' : res.status >= 500 ? 'server' : 'client'
    return { ok: false, status: res.status, kind, message: `Trae agent task HTTP ${res.status}: ${text}` }
  }
  if (!res.body) return null
  const tools = Array.isArray(input.tools) ? input.tools : []
  const iterator = v3Parts(sseEvents(res.body), tools, { tokensOf, callId })[Symbol.asyncIterator]()
  const buffered: any[] = []
  let visible = false
  try {
    for (;;) {
      const next = await iterator.next()
      if (next.done) break
      const part: any = next.value
      if (part?.error) {
        return { ok: false, status: 502, kind: 'server', message: `Trae agent task: ${part.error}`, ...(part.code != null ? { upstreamCode: part.code } : {}) } as TraeChatResult
      }
      buffered.push(part)
      if (part?.text || part?.reasoning || part?.call || part?.finish) { visible = true; break }
    }
  } catch (error: any) {
    const aborted = !!signal?.aborted
    return { ok: false, status: aborted ? 499 : 502, kind: aborted ? 'client' : 'server', message: `Trae agent task stream failed: ${String(error?.message ?? error)}` }
  }
  if (!visible && buffered.length === 0) return { ok: false, status: 502, kind: 'server', message: 'Trae agent task answered nothing' }
  const response = openAiResponse(buffered, iterator, model)
  // Diagnostic: tells the caller (and the ledger's response headers) this turn came
  // from Trae CN's agent task, not llm_utils_chat.
  response.headers.set('x-ai-credit-trae-transport', 'agent-task')
  return { ok: true, response }
}

/** OpenAI chat-completion SSE over the task's parts (same shape bridgeTraeSource emits). */
function openAiResponse(initial: any[], iterator: AsyncIterator<any>, model: string): Response {
  const id = `chatcmpl-${randomUUID().replaceAll('-', '').slice(0, 24)}`
  const created = Math.floor(Date.now() / 1000)
  const encoder = new TextEncoder()
  let usage: Record<string, unknown> | undefined
  const chunk = (delta: Record<string, unknown>, finishReason: string | null = null): Uint8Array => encoder.encode(`data: ${JSON.stringify({
    id, object: 'chat.completion.chunk', created, model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...(usage === undefined ? {} : { usage }),
  })}\n\n`)
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let callIndex = 0
      let finish = 'stop'
      const consume = (part: any): void => {
        if (!part || typeof part !== 'object') return
        if (part.reasoning) controller.enqueue(chunk({ reasoning_content: part.reasoning }))
        if (part.text) controller.enqueue(chunk({ content: part.text }))
        if (part.call) controller.enqueue(chunk({ tool_calls: [{ index: callIndex++, id: part.call.id, type: 'function', function: { name: part.call.name, arguments: part.call.arguments } }] }))
        if (part.usage) usage = part.usage
        if (part.finish) finish = part.finish
      }
      try {
        for (const part of initial) consume(part)
        for (;;) {
          const next = await iterator.next()
          if (next.done) break
          if (next.value?.error) throw new Error(String(next.value.error))
          consume(next.value)
        }
        controller.enqueue(chunk({}, finish))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      } catch (error: any) {
        controller.error(error instanceof Error ? error : new Error(String(error)))
      }
    },
    async cancel(reason) { try { await iterator.return?.(reason) } catch { /* ignore */ } },
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}
