import test from 'node:test';
import assert from 'node:assert/strict';
import {Platforms, __test_isAuthRejected as isAuthRejected} from '../src/platforms.mjs';

// CodeBuddy / WorkBuddy AI 的凭据是客户端 SQLite 里的加密 blob，网关没有续期能力。
// 客户端在后台刷新后把新 token 写回文件，而网关这一轮读到的可能是刷新前那一版：
// 上游回 401，但账号本身是好的。Platforms.health 在 401 时重读一次文件，
// 读到新 token 就重试一次；读不到就把原来的 401 原样上抛。

const account = {id: 'fixture-cb', platform: 'codebuddy', edition: 'cn'};

function fixture(resolve) {
  const credentials = {account: () => account, resolve};
  return new Platforms({value: {accounts: [account], upstreams: []}}, credentials);
}

test('only credential rejections are eligible for a reread', () => {
  // 判据决定要不要多读一次文件：放宽会把限流、超时、上游宕机也拖进来。
  assert.equal(isAuthRejected({status: 401}), true);
  assert.equal(isAuthRejected({status: 403}), true);
  assert.equal(isAuthRejected({code: 'provider_auth_rejected'}), true);
  assert.equal(isAuthRejected({code: 'provider_login_required'}), true);
  assert.equal(isAuthRejected({status: 429}), false);
  assert.equal(isAuthRejected({status: 500}), false);
  assert.equal(isAuthRejected({status: 502}), false);
  assert.equal(isAuthRejected({status: 504}), false);
  assert.equal(isAuthRejected({code: 'provider_network_error'}), false);
  assert.equal(isAuthRejected({code: 'provider_http_error'}), false);
  assert.equal(isAuthRejected(null), false);
  assert.equal(isAuthRejected(undefined), false);
});

test('a fresh token from the file is returned so the caller can retry once', async () => {
  let current = 'fixture-old';
  const p = fixture(async () => ({accessToken: current, principal: 'fixture-user', principalHash: 'fixture-owner'}));

  // 文件还没被客户端刷新：返回 null，调用方保留原 401，不假装成功。
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: 'fixture-old', principal: 'fixture-user'}), null);

  // 客户端刚刷新完：返回新凭据。
  current = 'fixture-new';
  const fresh = await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: 'fixture-old', principal: 'fixture-user'});
  assert.equal(fresh?.accessToken, 'fixture-new');
});

test('a reread that yields a different account is refused', async () => {
  // 桌面客户端换了登录账号：这是 principal_changed 的语义，不能当成同一账号的新 token 去重试。
  const p = fixture(async () => ({accessToken: 'someone-else', principal: 'other-user', principalHash: 'other-owner'}));
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: 'fixture-old', principal: 'fixture-user'}), null);
});

test('a failing reread keeps the original rejection instead of masking it', async () => {
  // 读文件失败（SQLite 被锁、文件正在重写）不能把「凭据被拒」盖成「文件读不了」。
  const p = fixture(async () => { throw Object.assign(new Error('state.vscdb locked'), {code: 'ERR_SQLITE_ERROR'}); });
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: 'fixture-old', principal: 'fixture-user'}), null);
});

test('nothing is reread when the rejected credential carries no token', async () => {
  let resolves = 0;
  const p = fixture(async () => { resolves++; return {accessToken: 'x', principal: 'fixture-user'}; });
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {}), null);
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: ''}), null);
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', null), null);
  assert.equal(resolves, 0, 'no token means the upstream rejected nothing');
});

test('a reread that returns no token is treated as no change', async () => {
  const p = fixture(async () => ({principal: 'fixture-user', principalHash: 'fixture-owner'}));
  assert.equal(await p.rereadRejectedDesktopCredential('fixture-cb', {accessToken: 'fixture-old', principal: 'fixture-user'}), null);
});
