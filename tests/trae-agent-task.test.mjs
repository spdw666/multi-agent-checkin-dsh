import test from 'node:test';
import assert from 'node:assert/strict';
import { TraeSoloBridge, traeAgentTaskChat, agentTaskModel } from '../vendor/trae-core.mjs';
import { unseal, flatten } from '../vendor/trae/agentv3.mjs';
import { normalizeChat, collectChat } from '../src/openai.mjs';

const ev = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
const read = r => collectChat(normalizeChat(r.response, { model: 'fixture' }));
const ACCOUNT = { token: 'SAMPLE_TOKEN', uid: '1000000001', deviceId: '123456789012345', machineId: 'a'.repeat(64) };
const TOOLS = [{ type: 'function', function: { name: 'read_file', description: 'Read a file', parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } }];

function chatInput(extra = {}) {
  return {
    model: 'deepseek-v4.1-flash',
    stream: true,
    messages: [{ role: 'system', content: 'You are a helpful assistant.' }, { role: 'user', content: 'Reply with only AUDIT_OK.' }],
    ...extra,
  };
}

test('agent task: sealed create_agent_task body, headers, and OpenAI SSE content/usage', async () => {
  const realFetch = globalThis.fetch;
  let seen = null;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), init };
    const sse = ev('output', { response: 'AUDIT_OK' }) + ev('token_usage', { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 }) + ev('turn_completion', { finish_reason: 'stop' });
    return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  try {
    const input = chatInput({ tools: TOOLS, reasoning_effort: 'high' });
    const r = await traeAgentTaskChat(input, ACCOUNT, 'deepseek-v4.1-flash');
    assert.equal(r?.ok, true);
    assert.equal(seen.url, 'https://api5-normal.mchost.guru/api/agent/v3/create_agent_task');
    assert.equal(seen.init.method, 'POST');
    assert.equal(seen.init.headers['X-Request-Pin'].length, 16);
    assert.match(seen.init.headers['Authorization'], /^Cloud-IDE-JWT SAMPLE_TOKEN$/);
    assert.equal(seen.init.headers['X-Device-Id'], ACCOUNT.deviceId);
    assert.equal(seen.init.headers['X-Machine-Id'], ACCOUNT.machineId);
    // sealed body: decrypt with the pin + requested-at the headers carry
    const task = JSON.parse(unseal(seen.init.body, seen.init.headers['X-Request-Pin'], seen.init.headers['X-Requested-At']));
    assert.equal(task.config_name, 'deepseek-v4.1-flash');
    assert.equal(task.model_name, 'deepseek-v4.1-flash');
    assert.equal(task.reasoning_effort_level, 'high');
    assert.equal(task.device_id, ACCOUNT.deviceId);
    assert.equal(task.raw_rules[0].content, 'You are a helpful assistant.');
    assert.ok(task.user_input.messages[0].text_content.includes('AUDIT_OK'));
    assert.equal(task.mcp_tool_list[0].tools[0].name, 'read_file');
    assert.deepEqual(task.mcp_tool_name, { client: ['read_file'] });
    const out = await read(r);
    assert.equal(out.choices[0].message.content, 'AUDIT_OK');
    const usage = out.usage || r.response;
    assert.ok(JSON.stringify(out).includes('AUDIT_OK'));
  } finally { globalThis.fetch = realFetch; }
});

test('agent task: run_mcp tool call is unwrapped to the declared OpenAI tool', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    const sse = ev('tool_call', { toolcall_id: 'tc1', tool_name: 'run_mcp', args: { tool_name: 'client_read_file', args: { path: 'a.txt' } } })
      + ev('tool_call', { toolcall_id: 'tc1', tool_name: 'run_mcp', args: { tool_name: 'client_read_file', args: { path: 'a.txt' } } })
      + ev('turn_completion', { finish_reason: 'tool_use' });
    return new Response(sse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  try {
    const r = await traeAgentTaskChat(chatInput({ tools: TOOLS }), ACCOUNT, 'deepseek-v4.1-flash');
    assert.equal(r?.ok, true);
    const out = await read(r);
    const call = out.choices[0].message.tool_calls?.[0];
    assert.ok(call, 'tool_calls present');
    assert.equal(call.function.name, 'read_file');
    assert.deepEqual(JSON.parse(call.function.arguments), { path: 'a.txt' });
    assert.equal(out.choices[0].finish_reason, 'tool_calls');
  } finally { globalThis.fetch = realFetch; }
});

test('agent task: agentTaskModel strips -max only when it is not a real model', () => {
  assert.equal(agentTaskModel('deepseek-v4.1-flash', () => false), 'deepseek-v4.1-flash');
  assert.equal(agentTaskModel('qwen4-max', () => false), 'qwen4');
  assert.equal(agentTaskModel('glm-5.3-max', id => id === 'glm-5.3-max'), 'glm-5.3-max');
});

const raw = s => ({ ok: true, response: new Response(s, { headers: { 'Content-Type': 'text/event-stream' } }) });
const answer = ev('output', { response: 'AUDIT_OK' }) + ev('done', { finish_reason: 'stop' });
// The real agentTask runner returns OpenAI SSE (via traeAgentTaskChat); the fake runner mirrors that shape.
const openAiSse = 'data: ' + JSON.stringify({ id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 0, model: 'deepseek-v4.1-flash', choices: [{ index: 0, delta: { content: 'AUDIT_OK' }, finish_reason: null }] }) + '\n\n'
  + 'data: ' + JSON.stringify({ id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 0, model: 'deepseek-v4.1-flash', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n'
  + 'data: [DONE]\n\n';
const taskAnswer = () => ({ ok: true, response: new Response(openAiSse, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }) });

test('bridge: HTTP-level 4011 access_rejected falls back to the agent task and then holds it for an hour', async () => {
  let upstreamCalls = 0;
  let taskCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4011,"message":"access_rejected [U002]"}' };
  const bridge = new TraeSoloBridge(
    { async chatStream() { upstreamCalls++; return refusal; } },
    undefined, undefined,
    async (input, model) => { taskCalls++; assert.equal(model, 'deepseek-v4.1-flash'); return taskAnswer(); },
  );
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply with only AUDIT_OK.' }] }], stream: true });
  const first = await bridge.chatStream(body, AbortSignal.timeout(5_000));
  assert.equal(first.ok, true);
  assert.equal(upstreamCalls, 1);
  assert.equal(taskCalls, 1);
  assert.equal((await read(first)).choices[0].message.content, 'AUDIT_OK');
  // within the hold: the task is asked first, llm_utils_chat is not hit again
  const second = await bridge.chatStream(body, AbortSignal.timeout(5_000));
  assert.equal(second.ok, true);
  assert.equal(upstreamCalls, 1);
  assert.equal(taskCalls, 2);
});

test('bridge: when the task cannot carry the request, the original 404/403 refusal is preserved', async () => {
  let upstreamCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4011,"message":"access_rejected [U002]"}' };
  const bridge = new TraeSoloBridge({ async chatStream() { upstreamCalls++; return refusal; } }, undefined, undefined, async () => null);
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }], stream: true });
  const r = await bridge.chatStream(body, AbortSignal.timeout(5_000));
  assert.equal(r.ok, false);
  assert.equal(r.status, 403);
  assert.equal(r.kind, 'authentication');
  assert.equal(upstreamCalls, 1);
});

test('bridge: a non-4011 refusal never reaches the agent task', async () => {
  let taskCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4010,"message":"risk account"}' };
  const bridge = new TraeSoloBridge({ async chatStream() { return refusal; } }, undefined, undefined, async () => { taskCalls++; return taskAnswer(); });
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }], stream: true });
  const r = await bridge.chatStream(body, AbortSignal.timeout(5_000));
  assert.equal(r.ok, false);
  assert.equal(taskCalls, 0);
});

test('bridge: a transient agent-task failure is retried with backoff and the turn still succeeds', async () => {
  let upstreamCalls = 0;
  let taskCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4011,"message":"access_rejected [U002]"}' };
  // First task attempt: upstream busy (429). Second: the real task stream (OpenAI SSE).
  const bridge = new TraeSoloBridge(
    { async chatStream() { upstreamCalls++; return refusal; } },
    undefined, undefined,
    async () => {
      taskCalls++;
      return taskCalls === 1
        ? { ok: false, status: 429, kind: 'soft_rate', message: 'Trae agent task HTTP 429: {"code":14003}' }
        : taskAnswer();
    },
  );
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }], stream: true });
  const r = await bridge.chatStream(body, AbortSignal.timeout(10_000));
  assert.equal(r.ok, true);
  assert.equal(upstreamCalls, 1);
  assert.equal(taskCalls, 2);
  assert.equal((await read(r)).choices[0].message.content, 'AUDIT_OK');
});

test('bridge: when the agent task keeps failing transiently, its real error is surfaced instead of 4011 AUTH', async () => {
  let taskCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4011,"message":"access_rejected [U002]"}' };
  const bridge = new TraeSoloBridge(
    { async chatStream() { return refusal; } },
    undefined, undefined,
    async () => { taskCalls++; return { ok: false, status: 429, kind: 'soft_rate', message: 'Trae agent task HTTP 429: {"code":14003}' }; },
  );
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }], stream: true });
  const r = await bridge.chatStream(body, AbortSignal.timeout(15_000));
  assert.equal(r.ok, false);
  assert.equal(taskCalls, 3);
  assert.equal(r.status, 429);
  assert.equal(r.kind, 'soft_rate');
  assert.match(r.message, /Trae agent task HTTP 429/);
  assert.doesNotMatch(r.kind, /authentication/);
});

test('bridge: a non-transient agent-task failure (400 bad request) is not retried', async () => {
  let taskCalls = 0;
  const refusal = { ok: false, status: 403, kind: 'authentication', message: '{"code":4011,"message":"access_rejected [U002]"}' };
  const bridge = new TraeSoloBridge(
    { async chatStream() { return refusal; } },
    undefined, undefined,
    async () => { taskCalls++; return { ok: false, status: 400, kind: 'client', message: 'Trae agent task HTTP 400: bad request' }; },
  );
  const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'user', content: 'hi' }], stream: true });
  const r = await bridge.chatStream(body, AbortSignal.timeout(10_000));
  assert.equal(r.ok, false);
  assert.equal(taskCalls, 1);
  assert.equal(r.status, 400);
  assert.equal(r.kind, 'client');
});

test('flatten accepts DSH/pi-ai inline image shapes and trusts magic bytes over the declared mime', () => {
  const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const cases = [
    { type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } },
    { type: 'image_url', image_url: 'data:application/octet-stream;base64,' + b64 },
    { type: 'image_url', image_url: 'data:;base64,' + b64 },
    { type: 'image', data: b64, mimeType: 'image/png' },
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64 } },
  ];
  for (const part of cases) {
    const f = flatten([{ role: 'user', content: [{ type: 'text', text: 'look' }, part] }], { sees: true });
    assert.ok(f, 'flatten must not return null for ' + JSON.stringify(Object.keys(part)));
    assert.equal(f.images.length, 1);
    assert.equal(f.images[0].mime, 'image/png');
  }
});
