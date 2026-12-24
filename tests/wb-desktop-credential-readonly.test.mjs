// WorkBuddy desktop-derived snapshots are READ-ONLY for the gateway.
//
// WorkBuddy rotates its refresh token on use. If the gateway refreshes a copy inherited from
// the official desktop client, the desktop client's own refresh token is revoked and the app is
// signed out (community: dsh-connect-workbuddy#451, dsh-workbuddy-bridge#59). The gateway must
// adopt a newer same-account native login (read + official verification) or tell the user to
// re-login — never call the refresh endpoint with a desktop-derived refresh token.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = process.env.CHECKIN_TEST_ROOT ?? fileURLToPath(new URL('../', import.meta.url));
const { CredentialManager } = await import(pathToFileURL(join(root, 'src/credentials.mjs')));
const { hash } = await import(pathToFileURL(join(root, 'src/util.mjs')));

async function fixture(t, { old = {}, nativeLogin = true } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wb-desktop-readonly-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const id = 'fixture-wb';
  const file = join(dir, 'accounts', id, 'workbuddy-session.json');
  await mkdir(join(file, '..'), { recursive: true });
  const oldCred = {
    accessToken: 'fixture-old-access', refreshToken: 'fixture-old-refresh', uid: 'fixture-principal', principal: 'fixture-principal',
    expiresAtMs: Date.now() + 3600000, domain: 'www.workbuddy.cn', edition: 'cn', ...old,
  };
  await writeFile(file, JSON.stringify(oldCred));
  const nativeFile = join(dir, 'native.info');
  await writeFile(nativeFile, JSON.stringify({ version: 1, note: 'fixture native bytes' }));
  const nativeCred = {
    accessToken: 'fixture-new-access', refreshToken: 'fixture-new-refresh', uid: 'fixture-principal', principal: 'fixture-principal',
    expiresAtMs: Date.now() + 7200000, domain: 'www.workbuddy.cn', edition: 'cn',
  };
  const account = { id, platform: 'workbuddy', edition: 'cn', enabled: true, credentials: { kind: 'file', file } };
  const config = { dataDir: dir, path: p => p, value: { accounts: [account] } };
  const manager = new CredentialManager(config, { bind: () => ({ ok: true, fingerprint: 'fixture-bound' }) });
  const counts = { nativeReads: 0, verifications: 0, refreshes: 0 };
  let nativeAvailable = nativeLogin;
  manager.workbuddyNativeRead = async () => {
    counts.nativeReads++;
    if (!nativeAvailable) return null;
    return { credential: nativeCred, source: { file: nativeFile, fingerprint: hash(await readFile(nativeFile)) } };
  };
  manager.workbuddyNativeVerify = async () => { counts.verifications++; return { authenticated: true }; };
  manager.workbuddyRefresh = async raw => {
    counts.refreshes++;
    return { ...raw, accessToken: 'fixture-rotated', refreshToken: 'fixture-rotated-refresh', expiresAtMs: Date.now() + 7200000 };
  };
  return { dir, id, file, old: oldCred, nativeCred, manager, counts, saved: () => readFile(file, 'utf8').then(JSON.parse), setNativeAvailable: v => { nativeAvailable = v; }, read: options => manager.resolve(id, options) };
}

test('legacy desktop snapshot (nativeRecoveredAt only): 401 rejects as read-only and NEVER calls the refresh endpoint', async t => {
  const f = await fixture(t, { old: { nativeRecoveredAt: '2026-12-24T06:47:45.129Z' }, nativeLogin: false });
  const before = await readFile(f.file);
  await assert.rejects(f.read({ renew: true, rejectedAccessToken: f.old.accessToken }), { code: 'wb_refresh_login_required' });
  assert.equal(f.counts.refreshes, 0);
  assert.deepEqual(await readFile(f.file), before);
});

test('desktop-marked snapshot (credentialOwner=desktop / renewable=false): 401 rejects as read-only, refresh not called', async t => {
  const f = await fixture(t, { old: { credentialOwner: 'desktop', renewable: false }, nativeLogin: false });
  await assert.rejects(f.read({ force: true, renew: true, rejectedAccessToken: f.old.accessToken }), { code: 'wb_refresh_login_required' });
  assert.equal(f.counts.refreshes, 0);
});

test('healthy desktop-marked snapshot still reads normally without native reads or refresh', async t => {
  const f = await fixture(t, { old: { credentialOwner: 'desktop', renewable: false } });
  const c = await f.read({ force: true });
  assert.equal(c.accessToken, f.old.accessToken);
  assert.deepEqual(f.counts, { nativeReads: 0, verifications: 0, refreshes: 0 });
});

test('adopting a native login marks the snapshot desktop/read-only; a later 401 with no newer native login refuses to rotate', async t => {
  const f = await fixture(t);
  const c = await f.read({ force: true, renew: true });
  assert.equal(c.accessToken, 'fixture-new-access');
  const saved = await f.saved();
  assert.equal(saved.credentialOwner, 'desktop');
  assert.equal(saved.renewable, false);
  assert.equal(saved.refreshToken, 'fixture-new-refresh');
  assert.equal(f.counts.refreshes, 0);
  // official client has not refreshed since: the old copied RT must not be consumed
  f.setNativeAvailable(false);
  await assert.rejects(f.read({ force: true, renew: true, rejectedAccessToken: saved.accessToken }), { code: 'wb_refresh_login_required' });
  assert.equal(f.counts.refreshes, 0);
});

test('desktop snapshot with a newer verified native login adopts it without refresh', async t => {
  const f = await fixture(t, { old: { nativeRecoveredAt: '2026-12-24T06:47:45.129Z' } });
  const c = await f.read({ force: true, renew: true, rejectedAccessToken: f.old.accessToken });
  assert.equal(c.accessToken, 'fixture-new-access');
  assert.equal(f.counts.refreshes, 0);
  assert.equal(f.counts.verifications, 1);
});

test('a plain gateway-owned snapshot (no desktop origin) keeps its existing single RT renewal path', async t => {
  const f = await fixture(t, { nativeLogin: false });
  const c = await f.read({ force: true, renew: true, rejectedAccessToken: f.old.accessToken });
  assert.equal(c.accessToken, 'fixture-rotated');
  assert.equal(f.counts.refreshes, 1);
});
