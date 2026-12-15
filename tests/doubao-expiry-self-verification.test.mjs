import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CredentialManager} from '../src/credentials.mjs';

// 2026-12-15：豆包 vault 的 expiresAtMs 记 2026-12-13 到期，但 12-15 实测 /alice/* 全 200、
// 当天签到 +200、历史连续 17 天。旧实现只按这个字段在本地拦死，卡片报
// "Desktop token expired; reopen the client to renew login" —— 一个仍然可用的会话连 provider 都走不到。
// 这类误判在 2026-11-26 的视频站已经吃过一次（cookie 期限 ≠ 令牌寿命）。
//
// 语义：expiresAtMs 只是「导入时上游报告的期限」，不是令牌死亡的证据。豆包的死活由
// doubaoHealth 的真实请求决定（上游 401 会如实抛错）。本测试锁住这两件事：
//   1) doubao 的过期 expiresAtMs 不再在凭据层被拦；
//   2) 其他平台（这里用 workbuddy 代表）的同一门禁**没有被顺手拆掉**。
test('doubao past expiresAtMs is not blocked locally; the upstream call decides', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dbe-'));
  try {
    const file = join(dir, 'doubao-session.json');
    // expiresAtMs 是过去时间：修复前必然抛 credential_expired
    await writeFile(file, JSON.stringify({
      accessToken: 'SAMPLE_TOKEN', principal: 'SAMPLE_PRINCIPAL',
      cookie: 'sid_guard=SAMPLE; sessionid=SAMPLE', deviceId: 'SAMPLE_DEVICE',
      expiresAtMs: Date.now() - 86_400_000,
    }));
    const config = {path: p => p, value: {accounts: [{id: 'SAMPLE_DOUBAO', platform: 'doubao', enabled: true, credentials: {kind: 'file', file}}]}, dataDir: dir};
    const ledger = {bind: (id, platform, principal) => ({ok: true, fingerprint: 'SAMPLE_FP'})};
    const manager = new CredentialManager(config, ledger);
    const credential = await manager.read(config.value.accounts[0]);
    assert.equal(credential.principal, 'SAMPLE_PRINCIPAL');
    assert.equal(credential.principalHash, 'SAMPLE_FP');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('a non-doubao file credential still refuses a past expiresAtMs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dbe2-'));
  try {
    const file = join(dir, 'sample-session.json');
    await writeFile(file, JSON.stringify({
      accessToken: 'SAMPLE_TOKEN', principal: 'SAMPLE_PRINCIPAL',
      expiresAtMs: Date.now() - 86_400_000,
    }));
    const config = {path: p => p, value: {accounts: [{id: 'SAMPLE_OTHER', platform: 'workbuddy', enabled: true, credentials: {kind: 'file', file}}]}, dataDir: dir};
    const ledger = {bind: () => ({ok: true, fingerprint: 'SAMPLE_FP'})};
    const manager = new CredentialManager(config, ledger);
    await assert.rejects(manager.read(config.value.accounts[0]), {code: 'credential_expired'});
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});
