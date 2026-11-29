import test from 'node:test';
import assert from 'node:assert/strict';

import {VIDEO_SESSION_AUTH_COOKIES,videoSessionCookieHeader,videoSessionAuthToken} from '../src/video-session-vault.mjs';
import {createProvider} from '../src/video-independent-b/providers.mjs';
import {cookieHeaderFor} from '../src/video-independent-a/independent-daily-provider.mjs';
import {AppError} from '../src/util.mjs';
import {readFileSync} from 'node:fs';

// 2026-10-31 liblib 线上故障：usertoken/webid 的浏览器 expirationDate 已过期（2026-10-31T05:52:14Z），
// 但官方 api2.liblib.art 仍返回 200 —— 本地把 expirationDate 当令牌失效证据，导致「已登录却报 login_required」。
// 契约：认证类 cookie 不按本地期限剔除，真失效只由上游 401 判定。
const PAST = 1793375534;   // 2026-10-31T05:52:14Z，故障当天的过期时刻
const FUTURE = 1830000000; // 远未来

const session = (platform, origin, cookies) => ({
  platform, origin, accessToken: undefined, principal: {id: 'u-1', kind: 'uuid'}, cookies
});

test('video session keeps expired auth cookies in the request while still dropping expired non-auth cookies', () => {
  const s = session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'acw_tc', value: 'waf-old', domain: 'api2.liblib.art', path: '/', secure: true, httpOnly: false, sameSite: 'lax', expirationDate: PAST},
    {name: 'theme', value: 'dark', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: false, sameSite: 'lax', expirationDate: PAST}
  ]);
  const header = videoSessionCookieHeader(s, 'https://www.liblib.art/');
  assert.match(header, /usertoken=tok-live/);
  assert.match(header, /webid=web-1/);
  assert.doesNotMatch(header, /theme=dark/, '非认证 cookie 过期后仍应剔除');
  assert.equal(videoSessionAuthToken(s, 'usertoken'), 'tok-live');
});

test('protocol-b provider still sends the expired liblib token and webid headers', async () => {
  const seen = [];
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'acw_tc', value: 'waf-old', domain: 'api2.liblib.art', path: '/', secure: true, httpOnly: false, sameSite: 'lax', expirationDate: PAST}
  ]), {
    now: () => Date.now(),
    transport: async req => {
      seen.push(req);
      return {status: 200, body: {code: 0, data: {uuid: 'u-1', id: 12621838}}, setCookies: []};
    }
  });
  const identity = await prov.verifyIdentity({bind: false});
  assert.equal(identity.authenticated, true);
  assert.equal(seen.length >= 1, true);
  assert.equal(seen[0].headers.token, 'tok-live', '过期 usertoken 必须仍然发出');
  assert.equal(seen[0].headers.webid, 'web-1', '过期 webid 必须仍然发出');
  assert.equal(seen[0].headers.token === '' , false);
});

test('an expired auth cookie is only rejected when the upstream says 401', async () => {
  for (const tokenExpiry of [PAST, FUTURE]) {
    const prov = createProvider(session('liblib', 'https://www.liblib.art', [
      {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: tokenExpiry},
      {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: tokenExpiry}
    ]), {
      transport: async () => ({status: 401, body: {code: 1001}, setCookies: []})
    });
    await assert.rejects(() => prov.verifyIdentity({bind: false}), e => e.code === 'login_required');
  }
});

// 2026-11-11 kling 线上故障：userId 与 kuaishou.ai.portal_st 的浏览器 expirationDate 到 11-10，
// 本地按期限剔除后上游返回 login:false -> canonical_identity_unknown（卡片「待检查 / 待获取」）。
// 实测同一对 cookie 过期后原样发送仍 login:true，且**缺任一都变 login:false**（两者必须一起发）。
test('kling keeps its expired session cookies because the upstream still accepts the pair', () => {
  const s = session('kling', 'https://klingai.com', [
    {name: 'did', value: 'did-live', domain: '.klingai.com', path: '/', expirationDate: FUTURE},
    {name: 'userId', value: '3951585498', domain: '.klingai.com', path: '/', expirationDate: PAST},
    {name: 'kuaishou.ai.portal_st', value: 'portal-live', domain: '.klingai.com', path: '/', expirationDate: PAST},
    {name: '__stripe_sid', value: 'stripe-old', domain: '.klingai.com', path: '/', expirationDate: PAST}
  ]);
  const header = cookieHeaderFor('https://klingai.com/api/user/profile_and_features', s.cookies, Date.now());
  assert.match(header, /userId=3951585498/, 'userId 过期后仍必须发送，否则上游 login:false');
  assert.match(header, /kuaishou\.ai\.portal_st=portal-live/, 'portal_st 过期后仍必须发送');
  assert.match(header, /did=did-live/);
  assert.doesNotMatch(header, /__stripe_sid=stripe-old/, '非认证 cookie 仍按期限剔除');
});

// 2026-11-12 kling 国际站线上故障：旧 kuaishou.ai.portal_st 被上游作废，余额端点返回
// 401 token value error（identity 仍 200 是弱校验假阳性）。会话令牌已改为
// klingcn.web.api_st + klingcn.web.api_ph，两者同样只由上游判死。
test('kling international site keeps the current api_st/api_ph pair after browser expiry', () => {
  const s = session('kling', 'https://klingai.com', [
    {name: 'userId', value: '3951585498', domain: '.klingai.com', path: '/', expirationDate: PAST},
    {name: 'klingcn.web.api_st', value: 'api-st-live', domain: '.klingai.com', path: '/', expirationDate: PAST},
    {name: 'klingcn.web.api_ph', value: 'api-ph-live', domain: '.klingai.com', path: '/', expirationDate: PAST},
    {name: '__stripe_sid', value: 'stripe-old', domain: '.klingai.com', path: '/', expirationDate: PAST}
  ]);
  const header = cookieHeaderFor('https://klingai.com/api/account/pointAndTicket', s.cookies, Date.now());
  assert.match(header, /klingcn\.web\.api_st=api-st-live/, 'api_st 过期后仍必须发送，否则余额端点 401 token value error');
  assert.match(header, /klingcn\.web\.api_ph=api-ph-live/);
  assert.doesNotMatch(header, /__stripe_sid=stripe-old/, '非认证 cookie 仍按期限剔除');
});

test('protocol-a cookieHeaderFor keeps expired identity cookies and drops other expired ones', () => {
  const cookies = [
    {name: 'sessionid', value: 'sid-live', domain: '.jianying.com', path: '/', expirationDate: PAST},
    {name: 'xmst', value: 'xmst-live', domain: '.jianying.com', path: '/', expirationDate: PAST},
    {name: 'ttwid', value: 'old', domain: '.jianying.com', path: '/', expirationDate: PAST}
  ];
  const header = cookieHeaderFor('https://jimeng.jianying.com/passport/account/info/v2/?account_sdk_source=web', cookies, Date.now());
  assert.match(header, /sessionid=sid-live/);
  assert.match(header, /xmst=xmst-live/);
  assert.doesNotMatch(header, /ttwid=old/);
});

test('the shared auth cookie list covers every platform token name used by the import rules', () => {
  for (const name of ['liblibai_usertoken','usertoken','usertoken_online','webid','_token','sessionid','sessionid_ss','_ai_token','userId','kuaishou.ai.portal_st']) {
    assert.equal(VIDEO_SESSION_AUTH_COOKIES.includes(name), true, `${name} 必须在认证名单里`);
  }
});
// api2.liblib.art 实测 8 次里 3 次 socket_timeout + 1 次 ECONNRESET（直连与代理同样抖）。
// 契约：传输层失败（未拿到响应）最多 3 次尝试；拿到响应（含 4xx/5xx）一律不重试，避免重复提交。
test('a transport outage is retried up to three attempts before surfacing transport_error', async () => {
  let calls = 0;
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => {
      calls++;
      if (calls < 3) throw Object.assign(new Error('socket hang up'), {code: 'ECONNRESET'});
      return {status: 200, body: {code: 0, data: {uuid: 'u-1', id: 12621838}}, setCookies: []};
    }
  });
  const identity = await prov.verifyIdentity({bind: false});
  assert.equal(identity.authenticated, true);
  assert.equal(calls, 3, '前两次抖动、第三次成功，共 3 次尝试');
});

test('persistent transport failure gives up after three attempts and reports transport_error', async () => {
  let calls = 0;
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => { calls++; const e = new Error('socket hang up'); e.code = 'ECONNRESET'; throw e; }
  });
  await assert.rejects(() => prov.verifyIdentity({bind: false}), e => e.code === 'transport_error');
  assert.equal(calls, 3, '失败也要跑满 3 次尝试，不是 1 次');
});

// 2026-10-31 回归：provider-video-independent 的 boundedTransport 把「没拿到响应」折成
// video_daily_transport_unknown 并标 transient。那仍是传输事实，必须重试；否则一次抖动
// 就被当成合同结论，卡片直接显示 502。业务错误（未标 transient）依旧一次即抛。
test('a transient AppError from the transport layer is retried like a transport outage', async () => {
  let calls = 0;
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => {
      calls++;
      if (calls < 3) throw Object.assign(new AppError('视频每日权益合同待核验', 502, 'video_daily_transport_unknown'), {beforeSubmission: false, transient: true});
      return {status: 200, body: {code: 0, data: {uuid: 'u-1', id: 12621838}}, setCookies: []};
    }
  });
  const identity = await prov.verifyIdentity({bind: false});
  assert.equal(identity.authenticated, true);
  assert.equal(calls, 3, '标了 transient 的传输失败要重试到成功，不能被当成一次结论');
});

test('an HTTP response is never retried, even when it is an error', async () => {
  let calls = 0;
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => { calls++; return {status: 500, body: {code: 500}, setCookies: []}; }
  });
  await assert.rejects(() => prov.verifyIdentity({bind: false}), e => e.code === 'upstream_http_error');
  assert.equal(calls, 1, '拿到响应就不重试');
});

// 2026-10-31 回归：rotatingTransport 遇到 4xx 时会用 Set-Cookie 判定登出并抛 AppError。
// 那不是传输抖动。若按「不是 ProviderError 就重试」放行，一次明确的登出会被重放三次。
test('a business AppError raised by the transport is surfaced at once instead of retried', async () => {
  let calls = 0;
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => { calls++; throw Object.assign(new AppError('登出已确认', 401, 'video_session_expired'), {beforeSubmission: true}); }
  });
  await assert.rejects(() => prov.verifyIdentity({bind: false}), e => e.code === 'video_session_expired');
  assert.equal(calls, 1, '业务错误必须立刻上抛，不重试');
});

// 2026-10-31 回归：重试循环把 req 挪进循环体后，循环外 onSetCookies 分支的 req.url 变成未定义，
// 表现为 liblib/hailuo 全部 502 "req is not defined"。带 Set-Cookie 的响应必须仍然可用。
test('a response carrying Set-Cookie is still routed to the credential updater after retries', async () => {
  const seenUrls = [];
  const prov = createProvider(session('liblib', 'https://www.liblib.art', [
    {name: 'usertoken', value: 'tok-live', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST},
    {name: 'webid', value: 'web-1', domain: 'www.liblib.art', path: '/', secure: true, httpOnly: true, sameSite: 'lax', expirationDate: PAST}
  ]), {
    transport: async () => ({status: 200, body: {code: 0, data: {uuid: 'u-1', id: 12621838}}, setCookies: ['acw_tc=fresh; Path=/; Domain=api2.liblib.art']}),
    onSetCookies: async (_cred, cookies, url) => { seenUrls.push({cookies, url}); return undefined; }
  });
  const identity = await prov.verifyIdentity({bind: false});
  assert.equal(identity.authenticated, true);
  assert.equal(seenUrls.length, 1, 'onSetCookies 必须被调用一次');
  assert.match(seenUrls[0].url, /^https:\/\/api2\.liblib\.art\//, '必须传来真实的请求 URL');
  assert.deepEqual(seenUrls[0].cookies, ['acw_tc=fresh; Path=/; Domain=api2.liblib.art']);
});

// 2026-11-29 kling 再次报 official_http_401：vault 与 provider 用的 origin 都是
// https://klingai.com，但 video-session-vault 的 targets 白名单只列了
// klingai.kuaishou.com / api.klingai.com / app.klingai.com —— 于是在真实 origin 上
// videoSessionCookieHeader 直接抛 video_session_target_invalid 或返回空串，上游一次
// 都没被问过。实测 api.klingai.com 返 404、app.klingai.com 返 302，只有 klingai.com
// 与 klingai.kuaishou.com 是真 host。这是「白名单漏了实际 origin」的第四次同型故障
// （kling 11-11 / liblib 10-31 / vidu 11-28 / 本次）。
test('kling targets accept the real origin klingai.com that vault and provider both use', () => {
  const s = session('kling', 'https://klingai.com', [
    {name: 'did', value: 'did-live', domain: '.klingai.com', path: '/', expirationDate: FUTURE},
    {name: 'userId', value: '3951585498', domain: '.klingai.com', path: '/', expirationDate: FUTURE},
    {name: 'klingcn.web.api_st', value: 'api-st', domain: '.klingai.com', path: '/', expirationDate: FUTURE},
    {name: 'klingcn.web.api_ph', value: 'api-ph', domain: '.klingai.com', path: '/', expirationDate: FUTURE}
  ]);
  const header = cookieHeaderFor('https://klingai.com/api/user/profile_and_features', s.cookies, Date.now());
  assert.ok(header.length > 0, 'klingai.com 上必须能构造出 cookie header');
  assert.ok(header.includes('userId='), 'userId 必须在');
  assert.ok(header.includes('klingcn.web.api_st='), 'api_st 必须在');
});

// 域隔离：.klingai.com 的 cookie 不能串到 .kuaishou.com 上（两者是不同站点）。
test('kling cookies scoped to .klingai.com never leak onto kuaishou.com', () => {
  const s = session('kling', 'https://klingai.com', [
    {name: 'userId', value: '3951585498', domain: '.klingai.com', path: '/', expirationDate: FUTURE}
  ]);
  const header = cookieHeaderFor('https://klingai.kuaishou.com/api/x', s.cookies, Date.now());
  assert.equal(header, '', '域不匹配时必须是空串，不能串用');
});

// 恶意域仍然必须被拒绝（B 侧 cookieHeaderFor 抛 credential_cookie_scope_invalid）。
test('kling targets still refuse unrelated hosts', () => {
  const s = session('kling', 'https://klingai.com', [
    {name: 'userId', value: '3951585498', domain: '.klingai.com', path: '/', expirationDate: FUTURE}
  ]);
  for (const host of ['evil.example.com', 'klingai.com.evil.com']) {
    assert.throws(() => cookieHeaderFor('https://' + host + '/api/x', s.cookies, Date.now()),
      (e) => e.code === 'credential_cookie_scope_invalid', host + ' 必须被拒绝');
  }
});
// 2026-11-29 重导链路也有坑：import-video-session-generic 的 kling auth 名单原本只有
// userId / portal_st / api_st / api_ph 四个，wanted = pairs.filter(...) 会把 did 与
// __stripe_mid 静默丢掉。实测去掉 did 立刻 canonical_identity_unknown —— 重导一次
// 还是坏的，而且看不出来为什么。名单必须与「实测最小有效组」一致。
// PLATFORMS 未导出，这里直接断言源码文本：改坏了这条就会红。
test('kling import spec keeps did and __stripe_mid, the pair the upstream actually requires', () => {
  const src = readFileSync(new URL('../scripts/import-video-session-generic.mjs', import.meta.url), 'utf8');
  const block = src.slice(src.indexOf('kling: {'), src.indexOf('}', src.indexOf('kling: {')));
  assert.ok(block.length > 0, '必须能在导入脚本里找到 kling 配置块');
  for (const name of ['userId', 'klingcn.web.api_st', 'klingcn.web.api_ph', 'did', '__stripe_mid']) {
    assert.ok(block.includes("'" + name + "'"), 'kling auth 名单必须包含 ' + name);
  }
  assert.ok(block.includes("origin: 'https://klingai.com'"), 'origin 必须是 provider 实际使用的那个');
  assert.ok(block.includes('.klingai.com'), 'domains 必须覆盖 .klingai.com');
});

// 2026-11-29：kling 原本不在 verifyVideoSessionIdentity 的支持列表里，导入只能写
// pending-direct-verification，而 pending 撞上既有 verified vault 的 principalHash
// 会 409 video_session_principal_changed —— 「重导一次还是坏」的最后一道门。
// kling 有不需要签名的 identity 端点，可以像 vidu/pixverse 一样在写入前核验主体。
test('verifyVideoSessionIdentity supports kling and reads login/userProfile from the data envelope', async () => {
  const { verifyVideoSessionIdentity, validateVideoSessionImport } = await import('../src/video-session-vault.mjs');
  const session = validateVideoSessionImport({
    platform: 'kling',
    origin: 'https://klingai.com',
    cookies: [{ name: 'userId', value: '1000000001', domain: '.klingai.com', path: '/', secure: true, httpOnly: true, sameSite: 'lax' }],
    principal: null,
    identityEvidence: { kind: 'pending-direct-verification' },
  });
  // 真实信封形状：login 与 userProfile 都在 .data 里（identityJson 不剥层）
  const envelope = { status: 200, result: 1, message: '', data: { login: true, userProfile: { userId: 1000000001 } } };
  const ok = await verifyVideoSessionIdentity(session, {
    fetchImpl: async () => new Response(JSON.stringify(envelope), { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  assert.equal(ok.principal, '1000000001');
  assert.equal(ok.principalHash.length, 64);

  // login:false 必须判死，不能当成「结构未知」放过
  const denied = { status: 200, result: 1, message: '', data: { login: false, userProfile: null } };
  await assert.rejects(
    verifyVideoSessionIdentity(session, {
      fetchImpl: async () => new Response(JSON.stringify(denied), { status: 200, headers: { 'content-type': 'application/json' } }),
    }),
    (e) => e.code === 'video_session_identity_invalid',
  );
});
