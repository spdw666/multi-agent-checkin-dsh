import { randomUUID } from 'node:crypto'
import { SseDecoder, decodeTraeEvent } from './sse.ts'
import type { TraeCatalog } from './catalog.ts'
import type { TraeChatResult, TraeUpstreamClient, TraeUpstreamErrorKind } from './upstream.ts'
import type { TraeAgentTaskRunner } from './agent-task.ts'

/** A refusal that means llm_utils_chat is turned away for this account (Trae code 4011, HTTP or in-stream). */
function isTrae4011Refusal(result: TraeChatResult): boolean {
  if (result.ok) return false
  return /"code"\s*:\s*4011\b/.test(result.message)
    || /\bcode 4011\b/.test(result.message)
    || (result as { upstreamCode?: number }).upstreamCode === 4011
}

/** After Trae CN's agent task answers once, ask it first for an hour (same hold as the reference plugin). */
const TRAE_AGENT_TASK_HOLD_MS = 60 * 60 * 1000

interface OpenAIToolCallDelta {
  index: number
  id?: string
  type?: 'function'
  function?: { name?: string; arguments?: string }
}

/**
 * One upstream failure as Trae reports it inside a 200 SSE body: an `error`
 * event, or any event carrying a `code` at or above Trae's error band.
 */
interface TraeFailure {
  code?: number
  message: string
  extra?: unknown
}

/**
 * What Trae's in-stream error codes mean. Measured 2026-10-01 on a live SG
 * credential (issue #19), by sending the same body to several functions:
 *
 *  - `1005` — the model needs a paid plan. Trae answers HTTP 200 with
 *    `event:error {"code":1005,"message":"","extra":"{\"plan\":1}"}`, so the
 *    gate is only visible in `extra.plan`; `gpt-6-sol` returned it under both
 *    `solo_work_remote` and `solo_agent_remote` on a free account.
 *  - `4011` — the function the request named does not serve that model. Its
 *    message claims "exceeded the rate limit", which is misleading: the same
 *    model answers normally when sent under `solo_work_remote`.
 *  - `4001` — `config_name` is not one this function serves.
 */
const TRAE_ERROR_HINTS: Readonly<Record<number, string>> = {
  1005: 'Trae requires a paid plan for this model; the current account\'s plan does not cover it',
  4001: 'Trae does not serve this model under the SOLO function the request used (config_name rejected)',
  4008: 'Trae quota is exhausted for the current account',
  4011: 'Trae SOLO code 4011 (generic refusal; upstream wording does not prove rate limiting)',
}

/** `extra` is a JSON *string* on the wire; unwrap it to read `plan`. */
function traeErrorPlan(extra: unknown): number | undefined {
  let value = extra
  if (typeof value === 'string') {
    try { value = JSON.parse(value) as unknown } catch { return undefined }
  }
  if (typeof value !== 'object' || value === null) return undefined
  const plan = (value as Record<string, unknown>)['plan']
  return typeof plan === 'number' ? plan : undefined
}

/** A readable message for an in-stream Trae failure, with its code preserved. */
export function describeTraeFailure(failure: TraeFailure): string {
  const plan = traeErrorPlan(failure.extra)
  const parts = [
    failure.code === undefined ? 'Trae refused the request' : TRAE_ERROR_HINTS[failure.code] ?? 'Trae refused the request',
    ...plan === undefined ? [] : [`plan ${plan}`],
    ...failure.code === undefined ? [] : [`Trae code ${failure.code}`],
  ]
  const detail = failure.message.trim()
  // Trae's own text is often a generic apology that contradicts the code, so it
  // is appended as detail rather than used as the message.
  return detail === '' ? parts.join(' · ') : `${parts.join(' · ')} · upstream: ${detail}`
}

/**
 * HTTP status + error kind for an in-stream failure, so the loopback shim can
 * answer with a real error instead of a truncated 200 stream.
 *
 * `1005` is a subscription gate; `4008` is exhausted quota (verified against
 * the account's 1700/1700 usage on 2026-10-13). 402 makes callers stop rather
 * than retry. Other codes keep their existing client-rejection classification.
 */
function classifyTraeFailure(failure: TraeFailure): { status: number; kind: TraeUpstreamErrorKind } {
  if (failure.code === 1005 || failure.code === 4008) return { status: 402, kind: 'hard_credit' }
  // 2026-12-19 correction: 4011's "exceeded the rate limit" text is a generic refusal,
  // NOT proof of throttling. The same account answered normally in the Trae client, a
  // minimal request through solo_work_remote succeeded, and sending this model through
  // solo_work_lite / solo_agent_remote produced the identical 4011 + rate-limit text
  // because those functions do not serve it. Heavy requests through the CORRECT
  // function can still intermittently get 4011 before any visible answer and succeed
  // on a later attempt. chatStream therefore retries 4011 a bounded number of times
  // on the same request before this fallback classification applies. soft_rate is only
  // the fail-safe after those retries are exhausted; it is not a claim that upstream
  // actually rate-limited the account.
  if (failure.code === 4011) return { status: 429, kind: 'soft_rate' }
  return { status: 400, kind: 'client' }
}

/** Short same-request retries for pre-answer 4011 refusals on the correct SOLO function. */
const TRAE_REFUSAL_RETRY_DELAYS_MS = [1500, 3000, 5000] as const

function waitForRetry(signal: AbortSignal, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(signal.reason); return }
    const onAbort = () => { clearTimeout(timer); reject(signal.reason) }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/** Recognise an in-stream failure event, or return undefined for anything else. */
function traeFailureOf(decoded: ReturnType<typeof decodeTraeEvent>): TraeFailure | undefined {
  if (decoded.type !== 'unknown') return undefined
  const payload = decoded.data as Record<string, unknown> | undefined
  const code = typeof payload?.['code'] === 'number' ? payload['code'] : undefined
  if (decoded.event !== 'error' && !(code !== undefined && code >= 4000)) return undefined
  return {
    ...code === undefined ? {} : { code },
    message: typeof payload?.['message'] === 'string' ? payload['message'] : '',
    ...payload?.['extra'] === undefined ? {} : { extra: payload['extra'] },
  }
}

function normalizeToolCalls(value: unknown): OpenAIToolCallDelta[] {
  if (!Array.isArray(value)) return []
  const calls: OpenAIToolCallDelta[] = []
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) continue
    const record = raw as Record<string, unknown>
    const rawFunction = typeof record['function_call'] === 'object' && record['function_call'] !== null
      ? record['function_call'] as Record<string, unknown>
      : typeof record['function'] === 'object' && record['function'] !== null
        ? record['function'] as Record<string, unknown>
        : {}
    const fn = {
      ...typeof rawFunction['name'] === 'string' ? { name: rawFunction['name'] } : {},
      ...typeof rawFunction['arguments'] === 'string' ? { arguments: rawFunction['arguments'] } : {},
    }
    calls.push({
      index: typeof record['index'] === 'number' ? record['index'] : calls.length,
      ...typeof record['id'] === 'string' ? { id: record['id'] } : {},
      ...record['type'] === 'function' ? { type: 'function' as const } : {},
      ...Object.keys(fn).length === 0 ? {} : { function: fn },
    })
  }
  return calls
}

/** Convert Trae's named SSE events into OpenAI chat-completion SSE chunks. */
export function bridgeTraeSoloStream(response: Response, model: string): Response {
  const source = response.body
  if (source === null) return new Response(null, { status: 502 })
  return bridgeTraeSource(source, model)
}

/** {@link bridgeTraeSoloStream} over an already-opened byte stream. */
function bridgeTraeSource(source: ReadableStream<Uint8Array>, model: string, discardedUsage: Record<string, number> = {}, attempts = 1): Response {
  const id = `chatcmpl-${randomUUID().replaceAll('-', '').slice(0, 24)}`
  const created = Math.floor(Date.now() / 1000)
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const sse = new SseDecoder()
  let sawToolCalls = false
  let emittedFinishReason = false
  let upstreamEnded = false
  let upstreamError: Error | undefined
  // OpenAI-shaped usage object. It is mostly flat counters, but
  // `prompt_tokens_details` nests the cache breakdown, so the value type is
  // widened beyond `number` rather than narrowing the cache fields away.
  let usage: Record<string, number | Record<string, number>> | undefined = Object.keys(discardedUsage).length ? {
    ...Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens'].filter(k => discardedUsage[k] !== undefined).map(k => [k, discardedUsage[k]])),
    prompt_tokens_details: Object.fromEntries(['cached_tokens', 'cache_write_tokens'].filter(k => discardedUsage[k] !== undefined).map(k => [k, discardedUsage[k]])),
    ...(discardedUsage['reasoning_tokens'] === undefined ? {} : { completion_tokens_details: { reasoning_tokens: discardedUsage['reasoning_tokens'] } }),
    trae_attempts: attempts,
  } : undefined

  const chunk = (delta: Record<string, unknown>, finishReason: string | null = null): Uint8Array => encoder.encode(`data: ${JSON.stringify({
    id,
    object: 'chat.completion.chunk',
    created,
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
    ...usage === undefined ? {} : { usage },
  })}\n\n`)

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = source.getReader()
      const consume = (event: ReturnType<SseDecoder['push']>[number]): void => {
        const decoded = decodeTraeEvent(event)
        if (decoded.type === 'unknown') {
          const failure = traeFailureOf(decoded)
          if (failure !== undefined) {
            // Trae surfaces quota/authorisation failures as an `error` event.
            // Surface it as a real upstream failure instead of letting DSH see
            // a completed-but-empty response (EMPTY_RESPONSE). Codes that arrive
            // before any output are turned into a real HTTP error by
            // {@link bridgeTraeSoloStreamOrFail}, which is the path the bridge
            // actually uses; this arm only covers a failure that interrupts an
            // already-streaming answer.
            upstreamError = new Error(describeTraeFailure(failure))
          }
          return
        }
        if (decoded.type === 'delta') {
          const delta: Record<string, unknown> = {}
          if (decoded.text !== '') delta['content'] = decoded.text
          if (decoded.reasoning !== undefined && decoded.reasoning !== '') delta['reasoning_content'] = decoded.reasoning
          const toolCalls = normalizeToolCalls(decoded.toolCalls)
          if (toolCalls.length > 0) {
            sawToolCalls = true
            delta['tool_calls'] = toolCalls
          }
          if (Object.keys(delta).length > 0) controller.enqueue(chunk(delta))
        } else if (decoded.type === 'usage') {
          // Trae reports cache accounting as `cache_read_input_tokens` /
          // `cache_creation_input_tokens`, a subset of `prompt_tokens` (OpenAI
          // convention, verified in docs/ISSUE10_DIAGNOSIS.md). Both are
          // forwarded under the canonical OpenAI spelling, which is what
          // pi-ai's parseChunkUsage reads (`prompt_tokens_details.cached_tokens`
          // / `.cache_write_tokens`); dropping them made every session report
          // "0 cache" even when Trae was serving a warm prefix cache.
          const cacheRead = decoded.cacheReadTokens
          const cacheWrite = decoded.cacheWriteTokens
          const details = {
            ...cacheRead === undefined ? {} : { cached_tokens: cacheRead },
            ...cacheWrite === undefined ? {} : { cache_write_tokens: cacheWrite },
          }
          usage = {
            ...decoded.inputTokens === undefined ? {} : { prompt_tokens: decoded.inputTokens },
            ...decoded.outputTokens === undefined ? {} : { completion_tokens: decoded.outputTokens },
            ...decoded.totalTokens === undefined ? {} : { total_tokens: decoded.totalTokens },
            // Omit the details object entirely when Trae sent neither field, so
            // a provider that never reports cache keeps its previous wire shape
            // instead of gaining `prompt_tokens_details: {}`.
            ...Object.keys(details).length === 0 ? {} : { prompt_tokens_details: details },
          }
          if (attempts > 1) usage['trae_attempts'] = attempts
          for (const field of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
            if (discardedUsage[field] !== undefined) usage[field] = (typeof usage[field] === 'number' ? usage[field] as number : 0) + discardedUsage[field]
          }
          if (discardedUsage['cached_tokens'] !== undefined || discardedUsage['cache_write_tokens'] !== undefined) {
            const details = (usage['prompt_tokens_details'] ?? {}) as Record<string, number>
            for (const field of ['cached_tokens', 'cache_write_tokens']) if (discardedUsage[field] !== undefined) details[field] = (details[field] ?? 0) + discardedUsage[field]
            usage['prompt_tokens_details'] = details
          }
          if (decoded.reasoningTokens !== undefined || discardedUsage['reasoning_tokens'] !== undefined) usage['completion_tokens_details'] = { reasoning_tokens: (decoded.reasoningTokens ?? 0) + (discardedUsage['reasoning_tokens'] ?? 0) }
        } else if (decoded.type === 'done') {
          upstreamEnded = true
          // Trae may send both `event: done` and a trailing `[DONE]`. Emit one
          // OpenAI finish chunk only; pi-ai requires a non-null finish_reason
          // before the stream closes.
          if (!emittedFinishReason) {
            // Mark the terminal state before erroring the controller so the
            // post-loop fallback never enqueues after controller.error().
            emittedFinishReason = true
            if (upstreamError !== undefined) {
              controller.error(upstreamError)
              return
            }
            controller.enqueue(chunk({}, sawToolCalls ? 'tool_calls' : decoded.finishReason || 'stop'))
          }
        }
      }
      try {
        while (true) {
          const next = await reader.read()
          if (next.done) break
          for (const event of sse.push(decoder.decode(next.value, { stream: true }))) consume(event)
        }
        for (const event of sse.finish()) consume(event)
        if (upstreamError !== undefined && !upstreamEnded) {
          controller.error(upstreamError)
          return
        }
        // A clean EOF is a valid Trae termination even when it omits an
        // explicit done event. Synthesize the required OpenAI finish chunk.
        if (!emittedFinishReason) {
          emittedFinishReason = true
          controller.enqueue(chunk({}, sawToolCalls ? 'tool_calls' : 'stop'))
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      } catch (error) {
        controller.error(error)
      } finally {
        reader.releaseLock()
      }
    },
    cancel(reason) { return source.cancel(reason) },
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

/**
 * How far {@link openTraeSource} reads before giving up on finding a failure.
 * Trae opens a real answer with small `metadata` / `timing_cost` events, so a
 * healthy stream is recognised well inside these bounds; they exist only so a
 * pathological stream cannot stall the response headers.
 */
const PEEK_MAX_CHUNKS = 64
const PEEK_MAX_BYTES = 262_144

/** Replay the bytes the peek consumed, then drain the rest of the upstream. */
function replayTraeSource(
  buffered: readonly Uint8Array[],
  reader: ReadableStreamDefaultReader<Uint8Array>,
  ended: boolean,
): ReadableStream<Uint8Array> {
  let index = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = buffered[index]
      if (chunk !== undefined) {
        index += 1
        controller.enqueue(chunk)
        return
      }
      if (ended) { controller.close(); return }
      const next = await reader.read()
      if (next.done) { controller.close(); return }
      controller.enqueue(next.value)
    },
    async cancel(reason) { await reader.cancel(reason).catch(() => {}) },
  })
}

/**
 * Open the upstream answer, failing fast when Trae refuses BEFORE producing any
 * output.
 *
 * This exists because Trae reports authorisation and subscription failures
 * inside a **200** SSE body. Relaying that as a 200 and aborting mid-stream
 * (what this bridge used to do) loses the code at the HTTP boundary: pi-ai only
 * sees a truncated stream and reports `Stream ended without finish_reason`,
 * which reads as a network fault and is retried five times — the exact symptom
 * in issue #19. Peeking until the first real output lets a refusal become a
 * normal error response with its code and plan intact.
 *
 * The peek is limited to the head of the stream and replayed verbatim, so a
 * healthy answer keeps streaming with no buffering beyond the first event.
 */
async function openTraeSource(response: Response): Promise<
  { ok: true; source: ReadableStream<Uint8Array> } | { ok: false; status: number; kind: TraeUpstreamErrorKind; message: string }
> {
  const body = response.body
  if (body === null) return { ok: false, status: 502, kind: 'server', message: 'Trae upstream returned no response body' }
  const reader = body.getReader()
  const decoder = new TextDecoder()
  const sse = new SseDecoder()
  const buffered: Uint8Array[] = []
  let bytes = 0
  let ended = false
  try {
    while (buffered.length < PEEK_MAX_CHUNKS && bytes < PEEK_MAX_BYTES) {
      const next = await reader.read()
      if (next.done) { ended = true; break }
      buffered.push(next.value)
      bytes += next.value.byteLength
      let answered = false
      for (const event of sse.push(decoder.decode(next.value, { stream: true }))) {
        const decoded = decodeTraeEvent(event)
        const failure = traeFailureOf(decoded)
        if (failure !== undefined) {
          await reader.cancel().catch(() => {})
          return { ok: false, ...classifyTraeFailure(failure), message: describeTraeFailure(failure) }
        }
        // Anything Trae itself recognises (`delta`, `usage`, `queue`,
        // `progress`, `done`) means it accepted the request; stop peeking and
        // stream from here.
        if (decoded.type !== 'unknown') answered = true
      }
      if (answered) break
    }
  } catch (error) {
    reader.releaseLock()
    return { ok: false, status: 0, kind: 'server', message: `transport error: ${String(error)}` }
  }
  return { ok: true, source: replayTraeSource(buffered, reader, ended) }
}

/**
 * Bridge an upstream answer, turning an early refusal into a real error result.
 *
 * The sibling {@link bridgeTraeSoloStream} stays synchronous and always answers
 * 200; it is the primitive, and this is the policy the bridge class uses.
 */
export async function bridgeTraeSoloStreamOrFail(response: Response, model: string): Promise<TraeChatResult> {
  const opened = await openTraeSource(response)
  if (!opened.ok) return opened
  return { ok: true, response: bridgeTraeSource(opened.source, model) }
}

/**
 * Observed DeepSeek V4.1 native responses can finish with reasoning only.
 * Hold only the pre-answer prefix: once text or any tool delta appears, never
 * replay the request. The original signal spans both attempts; no new budget.
 */
async function openTraeAnswer(response: Response, signal?: AbortSignal): Promise<
  { ok: true; source: ReadableStream<Uint8Array> } |
  { ok: false; status: number; kind: TraeUpstreamErrorKind; message: string; reasoningOnly?: boolean; discardedUsage?: Record<string, number>; upstreamCode?: number }
> {
  if (response.body === null) return { ok: false, status: 502, kind: 'server', message: 'Trae upstream returned no response body' }
  const reader = response.body.getReader(), decoder = new TextDecoder(), sse = new SseDecoder()
  const buffered: Uint8Array[] = []
  const discardedUsage: Record<string, number> = {}
  let bytes = 0, reasoning = false, visible = false, terminal = false, finishReason = '', ended = false
  const failure = (message: string, reasoningOnly = false) => ({ ok: false as const, status: 502, kind: 'server' as const, message, reasoningOnly, discardedUsage })
  const release = async () => { await reader.cancel().catch(() => {}); reader.releaseLock() }
  const abort = () => { void reader.cancel(signal?.reason).catch(() => {}) }
  signal?.addEventListener('abort', abort, { once: true })
  try {
    for (;;) {
      if (signal?.aborted) throw signal.reason
      const next = await reader.read()
      if (signal?.aborted) throw signal.reason
      let events: ReturnType<SseDecoder['push']>
      if (next.done) { ended = true; events = [...sse.push(decoder.decode()), ...sse.finish()] }
      else {
        bytes += next.value.byteLength
        if (bytes > 4 * 1024 * 1024 || buffered.length >= 4096) { await release(); return failure('Trae pre-answer prefix exceeds the 4 MiB / 4096 chunk bound') }
        buffered.push(next.value); events = sse.push(decoder.decode(next.value, { stream: true }))
      }
      for (const event of events) {
        const decoded = decodeTraeEvent(event), rejected = traeFailureOf(decoded)
        if (rejected) { await release(); return { ok: false, ...classifyTraeFailure(rejected), ...rejected.code === undefined ? {} : { upstreamCode: rejected.code }, message: describeTraeFailure(rejected) } }
        if (decoded.type === 'delta') {
          reasoning ||= !!decoded.reasoning?.length
          // Any tool fragment prevents replay, even if it is later invalid.
          visible ||= !!decoded.text.trim() || (Array.isArray(decoded.toolCalls) && decoded.toolCalls.length > 0)
        } else if (decoded.type === 'usage') {
          const counters = { prompt_tokens: decoded.inputTokens, completion_tokens: decoded.outputTokens, total_tokens: decoded.totalTokens, cached_tokens: decoded.cacheReadTokens, cache_write_tokens: decoded.cacheWriteTokens, reasoning_tokens: decoded.reasoningTokens }
          for (const [key, value] of Object.entries(counters)) if (typeof value === 'number' && Number.isFinite(value) && value >= 0) discardedUsage[key] = value
        } else if (decoded.type === 'done') { terminal = true; finishReason = decoded.finishReason }
      }
      if (visible) return { ok: true, source: replayTraeSource(buffered, reader, ended) }
      if (terminal || ended) {
        await release()
        const retryable = terminal && finishReason === 'stop' && reasoning
        return failure(retryable ? 'Trae reasoning-only stop: no visible answer or tool calls' : 'Trae stream ended without a visible answer or tool calls', retryable)
      }
    }
  } catch (error) {
    await release()
    return signal?.aborted
      ? { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled before a usable answer' }
      : { ok: false, status: 502, kind: 'server', message: 'Trae pre-answer stream read failed' }
  } finally { signal?.removeEventListener('abort', abort) }
}

/**
 * One resolved wire target: the `config_name` `llm_utils_chat` accepts, plus
 * the directory function that listed it. Trae's roster is split across several
 * SOLO-mode functions and a model is only callable through the one listing it
 * (glm-5.3 answers only under `solo_work_remote`), so the chat call replays it.
 */
export interface TraeWireTarget {
  configName: string
  function?: string
}

/** Resolves a display model id to its wire target (config_name + function). */
export type TraeWireResolver = (displayId: string) => TraeWireTarget | undefined

/** Native SOLO client wrapper used by the loopback OpenAI adapter. */
export class TraeSoloBridge implements TraeUpstreamClient {
  constructor(
    private readonly upstream: TraeUpstreamClient,
    private readonly catalog?: Pick<TraeCatalog, 'current'>,
    private readonly wireResolver?: TraeWireResolver,
    /** Trae CN agent-task fallback (create_agent_task) used when llm_utils_chat answers 4011. */
    private readonly agentTask?: TraeAgentTaskRunner,
  ) {}
  private taskHoldUntil = 0
  private lastTaskFailure: TraeChatResult | undefined

  /** Upstream busy / rate limit / stream drop on the agent task is worth another ask. */
  private static isTransientTaskFailure(result: TraeChatResult): boolean {
    if (result.ok) return false
    return result.status === 0 || result.status === 408 || result.status === 425 || result.status === 429 || result.status >= 500
  }

  /**
   * Ask the agent task, retrying transient failures with a short backoff. A success keeps
   * the task first for the next hour. Returns undefined when the task cannot carry this
   * request (or kept failing); `lastTaskFailure` then says why the task itself failed.
   */
  private async tryAgentTask(input: Record<string, unknown>, wireModel: string, signal?: AbortSignal): Promise<TraeChatResult | undefined> {
    if (this.agentTask === undefined) return undefined
    const delays = [0, 700, 1800]
    for (let attempt = 0; attempt < delays.length; attempt++) {
      if (signal?.aborted) return { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled' }
      if (delays[attempt] > 0) {
        try {
          if (signal) await waitForRetry(signal, delays[attempt])
          else await new Promise(resolve => setTimeout(resolve, delays[attempt]))
        } catch { return { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled' } }
      }
      let result: TraeChatResult | null = null
      try {
        result = await this.agentTask(input, wireModel, signal)
      } catch (error) {
        if (signal?.aborted) return { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled' }
        this.lastTaskFailure = { ok: false, status: 502, kind: 'server', message: `Trae agent task threw: ${String((error as Error)?.message ?? error).slice(0, 300)}` }
        if (attempt < delays.length - 1) continue
        return undefined
      }
      if (result?.ok) {
        this.taskHoldUntil = Date.now() + TRAE_AGENT_TASK_HOLD_MS
        this.lastTaskFailure = undefined
        return result
      }
      // null = the task cannot carry this request (images, empty, ...): not a task failure.
      if (!result) { this.lastTaskFailure = undefined; return undefined }
      this.lastTaskFailure = result
      if (!TraeSoloBridge.isTransientTaskFailure(result) || attempt === delays.length - 1) return undefined
    }
    return undefined
  }

  /**
   * When llm_utils_chat's answer is only "4011 access_rejected" and the agent task also
   * failed, report the task's real (usually transient) failure instead of a misleading
   * "authentication / invalid API key" error.
   */
  private taskFailureOr(fallback: TraeChatResult): TraeChatResult {
    const t = this.lastTaskFailure
    if (t && !t.ok && !fallback.ok && isTrae4011Refusal(fallback)) {
      return { ...t, message: `${t.message}; llm_utils_chat: ${fallback.message}` }
    }
    return fallback
  }

  async chatStream(bodyJson: string, signal?: AbortSignal): Promise<TraeChatResult> {
    // The model id doubles as the SSE chunk label; one model = one id, so the
    // label is exactly what DSH requested. DSH may retain a reasoning selection
    // while switching models: strip that stale option unless this exact model
    // advertises the corresponding wire value.
    let model = 'glm-5.2'
    let prepared = bodyJson
    let taskInput: Record<string, unknown> | undefined
    let taskModel = model
    this.lastTaskFailure = undefined
    try {
      const input = JSON.parse(bodyJson) as Record<string, unknown>
      taskInput = input
      if (typeof input['model'] === 'string' && input['model'] !== '') model = input['model']
      // Resolve the display model id to the real llm_utils_chat config_name.
      // The Remote directory id may differ from the wire id (e.g. Seed-Code).
      // Prefer the persisted catalog's `wireConfigName` when present, then fall
      // back to the startup wire resolver keyed by display name/id; the resolver
      // never depends on a user-refreshed or re-saved directory.
      const entry = this.catalog?.current().find(item => item.id === model)
      // The catalog row carries both halves once discovery has run; the
      // resolver covers ids that came from elsewhere (startup wire map).
      const fromCatalog = entry?.wireConfigName === undefined
        ? undefined
        : { configName: entry.wireConfigName, ...entry.wireFunction === undefined ? {} : { function: entry.wireFunction } }
      const fromResolver = this.wireResolver?.(model) ?? this.wireResolver?.(entry?.name ?? '')
      const target = fromCatalog ?? fromResolver
      const wireModel = target?.configName ?? model
      taskModel = wireModel
      const wireFunction = target?.function ?? entry?.wireFunction
      if (wireModel !== input['model']) {
        input['model'] = wireModel
      }
      // Stamp the directory function the model was discovered under, so the
      // upstream is asked through the function that actually lists it.
      if (wireFunction !== undefined && input['function'] !== wireFunction) {
        input['function'] = wireFunction
      }
      if (wireModel !== JSON.parse(bodyJson)['model'] || wireFunction !== undefined) {
        prepared = JSON.stringify(input)
      }
      if (typeof input['reasoning_effort'] === 'string') {
        const info = entry
        const efforts = info?.reasoningEfforts
        const requested = input['reasoning_effort']
        const mapped = efforts?.[requested as keyof typeof efforts]
        const allowed = efforts === undefined
          ? []
          : Object.values(efforts).filter((value): value is string => typeof value === 'string')
        if (typeof mapped === 'string') input['reasoning_effort'] = mapped
        else if (!allowed.includes(requested)) delete input['reasoning_effort']
        prepared = JSON.stringify(input)
      }
    } catch {
      return { ok: false, status: 400, kind: 'client', message: 'invalid JSON request' }
    }
    // A task that answered this account recently is asked first, so a refused
    // llm_utils_chat is not hit again on every turn.
    let triedTask = false
    if (this.agentTask !== undefined && Date.now() < this.taskHoldUntil && taskInput !== undefined) {
      triedTask = true
      const task = await this.tryAgentTask(taskInput, taskModel, signal)
      if (task) return task
      // Only "cannot carry" clears the hold; a transient task failure keeps the task first next turn.
      if (this.lastTaskFailure === undefined) this.taskHoldUntil = 0
    }
    if (model !== 'deepseek-v4.1-flash') {
      const result = await this.upstream.chatStream(prepared, signal)
      if (!result.ok) {
        if (!triedTask && isTrae4011Refusal(result) && taskInput !== undefined) {
          triedTask = true
          const task = await this.tryAgentTask(taskInput, taskModel, signal)
          if (task) return task
        }
        return this.taskFailureOr(result)
      }
      const bridged = await bridgeTraeSoloStreamOrFail(result.response, model)
      if (!bridged.ok && !triedTask && isTrae4011Refusal(bridged) && taskInput !== undefined) {
        triedTask = true
        const task = await this.tryAgentTask(taskInput, taskModel, signal)
        if (task) return task
      }
      return this.taskFailureOr(bridged)
    }
    const attemptSignal = signal ?? AbortSignal.timeout(120_000)
    let discardedUsage: Record<string, number> = {}
    let refusalRetries = 0
    let reasoningRetries = 0
    let attempt = 0
    let lastRetryReason = 'reasoning_only_stop'
    const rememberDiscardedUsage = (usage: Record<string, number> | undefined) => {
      if (usage === undefined) return
      for (const [key, value] of Object.entries(usage)) {
        if (typeof value === 'number' && Number.isFinite(value)) discardedUsage[key] = (discardedUsage[key] ?? 0) + value
      }
    }
    for (;;) {
      attempt++
      if (attemptSignal.aborted) return { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled before retry' }
      const result = await this.upstream.chatStream(prepared, attemptSignal)
      if (!result.ok) {
        // Trae CN's HTTP-level 4011 (e.g. 403 {"code":4011,"message":"access_rejected [U002]"})
        // is the endpoint turning this account away: ask the agent task instead.
        if (!triedTask && isTrae4011Refusal(result) && taskInput !== undefined) {
          triedTask = true
          const task = await this.tryAgentTask(taskInput, taskModel, attemptSignal)
          if (task) return task
        }
        return this.taskFailureOr(result)
      }
      const opened = await openTraeAnswer(result.response, attemptSignal)
      if (opened.ok) {
        const response = bridgeTraeSource(opened.source, model, discardedUsage, attempt)
        response.headers.set('x-ai-credit-trae-attempts', String(attempt))
        if (attempt > 1) response.headers.set('x-ai-credit-trae-retry-reason', lastRetryReason)
        return { ok: true, response }
      }
      rememberDiscardedUsage(opened.discardedUsage)
      if (opened.upstreamCode === 4011 && !triedTask && taskInput !== undefined) {
        triedTask = true
        const task = await this.tryAgentTask(taskInput, taskModel, attemptSignal)
        if (task) return task
        // The task itself already failed (after retries): surface its error, not the
        // llm_utils_chat 4011 refusal that DSH renders as "invalid API key".
        if (this.lastTaskFailure) return { ...this.lastTaskFailure, message: `${this.lastTaskFailure.message}; llm_utils_chat: Trae code 4011` }
      }
      // 4011 before any visible answer on the correct function is an intermittent
      // refusal: the identical request has succeeded seconds later. Retry the same
      // request a bounded number of times before surfacing soft_rate to the relay.
      if (opened.upstreamCode === 4011 && refusalRetries < TRAE_REFUSAL_RETRY_DELAYS_MS.length) {
        const delay = TRAE_REFUSAL_RETRY_DELAYS_MS[refusalRetries++]
        lastRetryReason = 'solo_refusal_4011'
        try { await waitForRetry(attemptSignal, delay) }
        catch { return { ok: false, status: 499, kind: 'client', message: 'Trae request cancelled before retry' } }
        continue
      }
      // Preserve the existing single replay for reasoning-only stops.
      if (opened.reasoningOnly && reasoningRetries < 1) { reasoningRetries++; continue }
      return { ...opened, message: opened.message + ' (attempts=' + attempt + ')' }
    }
  }
}
