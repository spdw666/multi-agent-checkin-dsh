// 一次性导入视频站会话：从浏览器 DevTools 的 "Copy as cURL" 或裸 Cookie 串写入本机 vault。
//
// 为什么需要这个脚本：Edge/Chrome 的 HttpOnly cookie 用 App-Bound Encryption（v20）加密，
// DPAPI 解不出明文，所以网关无法在后台自动取到浏览器里的新会话。
// 浏览器里的会话还有效、网关里的快照已经过期时，就用这个脚本重新灌一次。
//
// 支持：pixverse / liblib / hailuo / jimeng / kling / xiaoyunque
//
// 用法：
//   node scripts/import-video-session-generic.mjs --platform pixverse --cookie-file <curl 文本>
//   node scripts/import-video-session-generic.mjs --platform liblib --cookie "webid=..; usertoken=.."
//   （--config 省略时默认用脚本同级的 ../config.local.json）
import {readFile} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ConfigStore} from '../src/config.mjs';
import {writeVideoSessionVault,verifyVideoSessionIdentity} from '../src/video-session-vault.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');

// 每个站：vault 里认哪些 cookie、写进哪个 domain、origin 是什么。
// 只列**认证相关**的 cookie；流量类（_abck/ak_bmsc/bm_sz/acw_tc）不需要也不该覆盖。
const PLATFORMS = {
  vidu: {
    origin: 'https://www.vidu.cn',
    domains: ['.service.vidu.cn', '.vidu.cn', 'www.vidu.cn'],
    // 2026-11-28 实测：service.vidu.cn 的认证三件套，缺任一都 401。
    // JWT 自带 exp（标准 JWT），所以 tokenCookie 指向它 —— 过期只认它自己的 exp。
    auth: ['JWT', 'SSUID', 'Shunt'],
    tokenCookie: 'JWT',
  },
  pixverse: {
    origin: 'https://app.pixverse.ai',
    domains: ['.pixverse.ai', 'app.pixverse.ai'],
    auth: ['_ai_token'],
    // pixverse 用 Token 头而不是 cookie，_ai_token 的值就是 accessToken
    tokenCookie: '_ai_token',
  },
  liblib: {
    origin: 'https://www.liblib.art',
    domains: ['.liblib.art', 'www.liblib.art', 'api2.liblib.art'],
    auth: ['webid', 'usertoken', 'usertoken_online', 'liblibai_usertoken'],
    tokenCookie: null,
  },
  hailuo: {
    // 2026-12-06 实测：海螺国内站 hailuoai.com 与国际站 hailuoai.video 是两套账号，
    // 同一份 _token 在 .com 返回 200、在 .video 返回 401。默认取国内站（老大实际在用的）。
    // 要导国际站：--origin https://hailuoai.video
    origin: 'https://hailuoai.com',
    domains: ['.hailuoai.com', 'hailuoai.com', '.hailuoai.video', 'hailuoai.video'],
    auth: ['_token'],
    tokenCookie: '_token',
  },
  jimeng: {
    origin: 'https://jimeng.jianying.com',
    domains: ['.jianying.com', 'jimeng.jianying.com'],
    auth: ['sessionid', 'sessionid_ss'],
    tokenCookie: null,
  },
  kling: {
    origin: 'https://klingai.com',
    domains: ['.klingai.com', 'klingai.com', '.kuaishou.com', 'klingai.kuaishou.com'],
    auth: ['userId', 'klingcn.web.api_st', 'klingcn.web.api_ph', 'did', '__stripe_mid', 'kuaishou.ai.portal_st'],
    tokenCookie: null,
  },
  xiaoyunque: {
    origin: 'https://xyq.jianying.com',
    domains: ['.jianying.com', 'xyq.jianying.com'],
    auth: ['sessionid', 'sessionid_ss'],
    tokenCookie: null,
  },
};

// 把 DevTools 三种复制格式统一成「只含空格分隔、引号已归一」的文本：
//   bash  : -H 'cookie: a=b'      （单引号）
//   cmd   : -H ^"cookie: a=b^"    （^ 转义 + 双引号，Windows 默认格式）
//   ps    : -H "cookie: a=b"      （双引号）
// 不归一化时，cmd 格式的 ^" 会让下面的引号正则全部失配，表现为「解析出 0 个 cookie」。
const normalizeCurlText = raw => String(raw ?? '')
  .replace(/\^"/g, '"')            // cmd 的 ^" → "
  .replace(/\^\r?\n/g, ' ')        // cmd 的续行符 ^ + 换行
  .replace(/\\\r?\n/g, ' ')        // bash 的续行符 \ + 换行
  .replace(/\r\n/g, '\n');

// 预检（OPTIONS）请求永远不带 cookie —— 浏览器只发 CORS 头。
// 复制到这种请求时，正则再准也拿不到 JWT，必须直接说清楚，不能只报「缺少认证 cookie」。
const looksLikePreflight = text =>
  /-X\s+['"]?OPTIONS\b/i.test(text) ||
  /access-control-request-(?:method|headers)\s*:/i.test(text);

const parseCookieString = raw => {
  const text = normalizeCurlText(raw);
  // cURL 里是 -H 'cookie: a=b; c=d'（也可能带 -b 'a=b; c=d'）；
  // DevTools 的 Copy as cURL 有时把 cookie 拆成多个 -H。全部收集后合并。
  // 引号类同时接受 ' 和 " —— 归一化后 cmd 格式也是 "。
  const pairs = [];
  const headerRe = /(?:^|[\s'"])(?:-H|--header)\s+['"]([^'"]*)['"]/gi;
  let m;
  while ((m = headerRe.exec(text))) {
    const line = m[1];
    const ci = /^\s*cookie:\s*(.+)$/i.exec(line);
    if (ci) for (const part of ci[1].split(';')) pushPair(part, pairs);
    const bi = /^\s*b:\s*(.+)$/i.exec(line);
    if (bi) for (const part of bi[1].split(';')) pushPair(part, pairs);
  }
  // -b 'a=b; c=d'
  const bRe = /(?:^|[\s'"])(?:-b|--cookie)\s+['"]([^'"]*)['"]/gi;
  while ((m = bRe.exec(text))) for (const part of m[1].split(';')) pushPair(part, pairs);
  // 兜底：整段就是裸 cookie 串。
  // 但不能对 cURL 文本做这件事 —— 那会把 "--url https://..." 之类的参数当成 cookie，
  // 造出一堆垃圾键值，反而掩盖「这条请求本来就没带 cookie」的真实原因。
  const looksLikeCurl = /\bcurl\b|(?:^|\s)-[HbX]\s/i.test(text);
  if (!pairs.length && !looksLikeCurl) {
    for (const part of text.split(';')) pushPair(part, pairs);
  }
  const seen = new Map();
  for (const p of pairs) if (!seen.has(p.name)) seen.set(p.name, p);
  return [...seen.values()];
};

function pushPair(part, out) {
  const i = part.indexOf('=');
  if (i < 1) return;
  const name = part.slice(0, i).trim();
  const value = part.slice(i + 1).trim();
  // 空值必须保留：vidu 的 Shunt 实测就是空串，缺了它上游照样 401。
  // 只挡「没有名字」的噪声。
  if (name) out.push({ name, value });
}

const jwtPayload = value => {
  try {
    const seg = String(value).split('.');
    if (seg.length < 2) return null;
    return JSON.parse(Buffer.from(seg[1], 'base64url').toString('utf8'));
  } catch { return null; }
};

export async function importVideoSession({ platform, rawCookie, configFile, origin: originOverride }) {
  const spec = PLATFORMS[platform];
  if (!spec) throw new Error('不支持的 platform: ' + platform + '（可用：' + Object.keys(PLATFORMS).join(', ') + '）');

  // 2026-12-06：海螺有国内站（hailuoai.com）与国际站（hailuoai.video）两套账号，
  // 同一份 _token 不能跨站用。默认取 spec.origin，可用 --origin 显式指定另一站。
  // 只允许 spec.domains 里列过的站点 —— 防止把 cookie 写到任意域名。
  let origin = spec.origin;
  if (originOverride) {
    const wanted = String(originOverride).replace(/\/+$/, '');
    const host = (() => { try { return new URL(wanted).hostname; } catch { return null; } })();
    if (!host) throw new Error('--origin 不是合法 URL: ' + originOverride);
    const allowed = spec.domains.map(d => d.replace(/^\./, ''));
    if (!allowed.includes(host)) {
      throw new Error('--origin 的域名不在该平台白名单内。允许：' + allowed.join(' / ') + '；收到：' + host);
    }
    if (!/^https:\/\//.test(wanted)) throw new Error('--origin 必须是 https://');
    origin = wanted;
  }
  // 写进 cookie 的 domain 用 origin 对应的那一条（hailuo 的 .com / .video 各有自己的域）。
  const originHost = new URL(origin).hostname;
  const cookieDomain = spec.domains.find(d => d.replace(/^\./, '') === originHost) ?? spec.domains[0];

  const config = new ConfigStore(resolve(configFile ?? resolve(ROOT, 'config.local.json')));
  await config.load();
  const account = config.value.accounts.find(a => a.platform === platform && a.enabled !== false);
  if (!account) throw new Error('配置里没有启用中的 ' + platform + ' 账号');
  const file = config.path(account.credentials?.file ?? '');
  if (!file) throw new Error(platform + ' 账号没有 credentials.file');

  const pairs = parseCookieString(rawCookie);
  if (!pairs.length) {
    // 预检请求（OPTIONS）是浏览器自动发的 CORS 探测，规范上不带 cookie。
    // 复制到它时一条 cookie 都解析不出来，必须直接点明，否则用户会反复重试同一条。
    if (looksLikePreflight(normalizeCurlText(rawCookie))) {
      throw new Error(
        '复制的是预检请求（OPTIONS / access-control-request-*），这类请求永远不带 cookie。\n' +
        '请在 Network 面板里改选同域名下 **Method 为 GET 或 POST** 的那条（通常是列表里靠下的同名请求），' +
        '再右键 Copy as cURL。'
      );
    }
    throw new Error('没能从输入里解析出任何 cookie');
  }
  const wanted = pairs.filter(p => spec.auth.includes(p.name));
  if (!wanted.length) {
    throw new Error('缺少认证 cookie。需要其一：' + spec.auth.join(' / ') +
      '；拿到的：' + pairs.map(p => p.name).join(', '));
  }

  // token 自身的过期时间优先；cookie 的 expirationDate 只是浏览器行为，不作有效性依据。
  // 标准 JWT 用 exp（秒）；pixverse 用自定义 ExpireTime（秒）。两种都认。
  const tokenPair = spec.tokenCookie ? wanted.find(p => p.name === spec.tokenCookie) : null;
  const ttlSource = tokenPair ?? wanted[0];
  const payload = jwtPayload(ttlSource.value);
  const expSec = Number.isFinite(payload?.exp) ? payload.exp
    : Number.isFinite(payload?.ExpireTime) ? payload.ExpireTime
    : null;
  const expiresAtMs = expSec !== null ? expSec * 1000 : undefined;

  const cookies = wanted.map(p => ({
    name: p.name,
    value: p.value,
    domain: cookieDomain,
    path: '/',
    secure: true,
    httpOnly: true,
    sameSite: 'lax',
    // 不写 cookie 级 expirationDate：那会把一个仍有效的令牌按浏览器习惯判死。
  }));

  // validateVideoSessionImport 要求：principal 必须为 null（身份随后由 vault 写入），
  // identityEvidence.kind 必须是 'pending-direct-verification'。
  const session = {
    platform,
    principal: null,
    origin,
    cookies,
    identityEvidence: { kind: 'pending-direct-verification' },
    // 2026-11-28：vidu 的 JWT 只当 Cookie 用，**不能**写成 accessToken ——
    // 写了会让 resolveVideoDailyCredential 认为「有独立令牌」，从而跳过 JWT exp 判定，
    // 而且旧代码会把它拼成 `Authorization: Token <jwt>` 让上游直接 400 TokenInvalid。
    ...(tokenPair && platform !== 'vidu' ? { accessToken: tokenPair.value } : {}),
    ...(expiresAtMs ? { expiresAtMs } : {}),
  };

  // 必须先向上游核验主体再写入：既有的 vault 带 principalHash，
  // 直接拿 principal=null 写会命中 video_session_principal_changed(409)。
  // vidu / pixverse 有官方 identity 端点；其余站没有，只能置 pending 由首次 health 补齐。
  let identity = null;
  // kling 2026-11-29：它有不需要签名的 identity 端点（/api/user/profile_and_features），
  // 可以像 vidu/pixverse 一样在写入前核验主体。不做这一步就只能写 pending，
  // 而 pending 撞上既有 verified vault 的 principalHash 会 409 —— 重导永远失败。
  if (platform === 'vidu' || platform === 'pixverse' || platform === 'kling') {
    identity = await verifyVideoSessionIdentity(session);
  }

  const saved = await writeVideoSessionVault(
    file,
    session,
    identity ? { principal: identity.principal, expectedPrincipalHash: identity.principalHash } : {},
  );
  return {
    file,
    platform,
    state: saved.state,
    cookieNames: cookies.map(c => c.name),
    hasAccessToken: Boolean(tokenPair),
    sessionExpiresAt: expiresAtMs ? new Date(expiresAtMs).toISOString() : null,
  };
}

if (process.argv[1] && import.meta.url === new URL('file://' + resolve(process.argv[1]).replace(/\\/g, '/')).href) {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf(n); return i === -1 ? undefined : args[i + 1]; };
  const platform = opt('--platform');
  if (!platform) { console.error('需要 --platform pixverse|liblib|hailuo|jimeng|kling|xiaoyunque'); process.exitCode = 2; }
  else {
    const cookieFile = opt('--cookie-file');
    const inline = opt('--cookie');
    const rawCookie = cookieFile ? await readFile(resolve(cookieFile), 'utf8') : inline;
    if (!rawCookie) { console.error('需要 --cookie "..." 或 --cookie-file PATH'); process.exitCode = 2; }
    else {
      try {
        const r = await importVideoSession({ platform, rawCookie, configFile: opt('--config'), origin: opt('--origin') });
        console.log(JSON.stringify(r, null, 1));
      } catch (e) {
        console.error('导入失败: ' + (e?.message ?? e));
        process.exitCode = 1;
      }
    }
  }
}
