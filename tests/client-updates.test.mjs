import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  compareVersions, parseLatestYml, fieldValue, normalizeClientUpdates,
  readInstalledVersion, fetchLatestVersion, checkTarget, runClientUpdateCheck,
  clientUpdateDue, mergeTargets, traeUpdateIdentity
} from '../src/client-updates.mjs';

test('compareVersions treats build suffixes as the same release', () => {
  assert.equal(compareVersions('5.8.3', '5.8.3.41334564'), 'same');
  assert.equal(compareVersions('4.12.1', '4.12.2.41207131'), 'newer');
  assert.equal(compareVersions('5.8.4.41366630', '5.8.4'), 'same');
  assert.equal(compareVersions('1.0.38', '1.0.31'), 'older');
  assert.equal(compareVersions('2026.10.13', '2026.10.16'), 'newer');
  assert.equal(compareVersions('0.9.38', '0.9.39'), 'newer');
  assert.equal(compareVersions('', '1.0.0'), 'unknown');
  assert.equal(compareVersions('desktop-v0.0.45', '0.0.48'), 'newer');
});

test('parseLatestYml reads the version line only', () => {
  assert.equal(parseLatestYml("version: 0.4.8\nfiles:\n  - url: x\n"), '0.4.8');
  assert.equal(parseLatestYml("version: '1.2.3'\npath: y"), '1.2.3');
  assert.equal(parseLatestYml('files: []'), '');
});

test('fieldValue supports dotted paths', () => {
  assert.equal(fieldValue({a: {b: {c: '9.9.9'}}}, 'a.b.c'), '9.9.9');
  assert.equal(fieldValue({version: '1'}, 'version'), '1');
  assert.equal(fieldValue({}, 'x.y'), undefined);
});

test('normalizeClientUpdates tolerates partial config', () => {
  assert.deepEqual(normalizeClientUpdates(undefined), {enabled: true, intervalHours: 24, timeoutMs: 15000, targets: {}});
  assert.equal(normalizeClientUpdates({enabled: false, intervalHours: 6}).intervalHours, 6);
  assert.equal(normalizeClientUpdates({enabled: 'yes'}).enabled, true);
});

test('mergeTargets applies per-client overrides without dropping defaults', () => {
  const targets = mergeTargets({trae: {enabled: false}, qoder: {latestUrl: 'https://example.test/latest.yml'}});
  const trae = targets.find((t) => t.id === 'trae');
  const qoder = targets.find((t) => t.id === 'qoder');
  assert.equal(trae.enabled, false);
  assert.equal(qoder.latest.type, 'feed');
  assert.equal(qoder.latest.url, 'https://example.test/latest.yml');
  assert.ok(targets.length >= 15);
});

function syntheticAsar(pkg) {
  const data = Buffer.from(JSON.stringify(pkg));
  const header = Buffer.from(JSON.stringify({files: {'package.json': {size: data.length, offset: 0}}}));
  const head = Buffer.alloc(16);
  head.writeUInt32LE(4, 0);
  head.writeUInt32LE(header.length + 8, 4);
  head.writeUInt32LE(header.length + 4, 8);
  head.writeUInt32LE(header.length, 12);
  return Buffer.concat([head, header, data]);
}

test('readInstalledVersion supports json, asar and asarUnpacked layouts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'client-updates-'));
  try {
    await mkdir(join(root, 'json-app', 'resources'), {recursive: true});
    await writeFile(join(root, 'json-app', 'resources', 'install-manifest.json'), JSON.stringify({appVersion: '5.8.3'}));
    const fromJson = await readInstalledVersion({
      install: join(root, 'json-app'),
      version: {type: 'json', file: 'resources/install-manifest.json', field: 'appVersion'}
    });
    assert.equal(fromJson.installed, '5.8.3');

    await mkdir(join(root, 'asar-app', 'resources'), {recursive: true});
    await writeFile(join(root, 'asar-app', 'resources', 'app.asar'), syntheticAsar({name: 'qoder', version: '0.4.4'}));
    const fromAsar = await readInstalledVersion({install: join(root, 'asar-app'), version: {type: 'asar'}});
    assert.equal(fromAsar.installed, '0.4.4');

    await mkdir(join(root, 'unpacked-app', 'resources', 'app.asar.unpacked'), {recursive: true});
    await writeFile(join(root, 'unpacked-app', 'resources', 'app.asar.unpacked', 'package.json'), JSON.stringify({version: '0.9.38'}));
    const fromUnpacked = await readInstalledVersion({install: join(root, 'unpacked-app'), version: {type: 'asarUnpacked'}});
    assert.equal(fromUnpacked.installed, '0.9.38');

    const missing = await readInstalledVersion({install: join(root, 'nope'), version: {type: 'asar'}});
    assert.equal(missing.installed, '');
    assert.match(missing.error, /ENOENT|not found/);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('an asarUnpacked client whose manifest stays packed is still detected', async () => {
  // Loomy 2.0.2 ships resources/app.asar.unpacked/node_modules/** but keeps
  // package.json inside app.asar. Reading only the unpacked copy raised ENOENT and
  // the card said "not installed" for a fully installed client.
  const root = await mkdtemp(join(tmpdir(), 'client-updates-packed-'));
  try {
    const app = join(root, 'packed-app');
    await mkdir(join(app, 'resources', 'app.asar.unpacked', 'node_modules', 'dep'), {recursive: true});
    await writeFile(join(app, 'resources', 'app.asar'), syntheticAsar({name: 'loomy', version: '2.0.2'}));

    const detected = await readInstalledVersion({install: app, version: {type: 'asarUnpacked'}});
    assert.equal(detected.installed, '2.0.2');
    assert.equal(detected.error, undefined);

    // The unpacked manifest still wins when the packer actually left one there.
    await writeFile(join(app, 'resources', 'app.asar.unpacked', 'package.json'), JSON.stringify({version: '2.0.3'}));
    const unpackedFirst = await readInstalledVersion({install: app, version: {type: 'asarUnpacked'}});
    assert.equal(unpackedFirst.installed, '2.0.3');

    // A client with neither manifest is still reported as not detected, with the
    // archive error rather than a silent empty version.
    const bare = join(root, 'bare-app');
    await mkdir(join(bare, 'resources'), {recursive: true});
    const absent = await readInstalledVersion({install: bare, version: {type: 'asarUnpacked'}});
    assert.equal(absent.installed, '');
    assert.match(absent.error, /ENOENT|not found/);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('a CLI-only install is reported as cli_only instead of "not installed"', async () => {
  // OpenCode installed as CLI: resources/opencode-cli.exe with no app.asar shell.
  // Reading app.asar raised ENOENT, so the row claimed the client was missing.
  const root = await mkdtemp(join(tmpdir(), 'client-updates-cli-'));
  try {
    const app = join(root, 'cli-app');
    await mkdir(join(app, 'resources'), {recursive: true});
    // The exe branch shells out to PowerShell, so drive it through the declared
    // fallback shape instead: no CLI binary, but a packed shell present.
    await writeFile(join(app, 'resources', 'app.asar'), syntheticAsar({name: 'opencode', version: '2.6.1'}));
    const viaFallback = await readInstalledVersion({
      install: app,
      version: {type: 'exe', file: 'resources/opencode-cli.exe', cliOnly: true, fallback: {type: 'asar'}}
    });
    assert.equal(viaFallback.installed, '2.6.1');
    // Resolving through the packed shell means this is a desktop install, so the
    // CLI-only marker must be absent (not merely false).
    assert.ok(!viaFallback.cliOnly, 'a desktop shell must not be reported as CLI-only');

    // Neither layout present: keep the primary (CLI) error, not the fallback's.
    const bare = join(root, 'bare');
    await mkdir(join(bare, 'resources'), {recursive: true});
    const absent = await readInstalledVersion({
      install: bare,
      version: {type: 'exe', file: 'resources/opencode-cli.exe', cliOnly: true, fallback: {type: 'asar'}}
    });
    assert.equal(absent.installed, '');
    assert.equal(absent.cliOnly, undefined);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('checkTarget turns a cliOnly detection into the cli_only status', async () => {
  // The readInstalledVersion layer alone is not enough: checkTarget must refuse to
  // compare a CLI version against a desktop release number, or the row would read
  // "update available" for a working CLI install.
  const root = await mkdtemp(join(tmpdir(), 'client-updates-cli-status-'));
  try {
    const app = join(root, 'cli-app');
    await mkdir(join(app, 'resources'), {recursive: true});
    await writeFile(join(app, 'resources', 'app.asar'), syntheticAsar({name: 'opencode', version: '1.4.4'}));
    const result = await checkTarget({
      id: 'opencode', name: 'OpenCode 桌面版', install: app,
      // Force the CLI-only path without a real exe: the fallback resolves a version,
      // so declare the CLI layout as already satisfied via a stub target.
      version: {type: 'asar', cliOnly: true},
      latest: {type: 'json', url: 'https://example.test/opencode', field: 'version'}
    }, {enabled: true}, {
      fetchImpl: async () => new Response(JSON.stringify({version: '2.6.1'}), {status: 200})
    });
    assert.equal(result.installed, '1.4.4');
    assert.equal(result.cliOnly, true);
    assert.equal(result.status, 'cli_only');
    assert.equal(result.compare, 'unknown', 'a CLI version must not be compared to a desktop release');
    assert.match(result.note, /命令行安装/);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('ahead and CLI-only notes come from the target instead of one shared sentence', async () => {
  const base = {enabled: true};
  // ahead: a target-specific note replaces the generic one.
  const aheadTarget = {
    id: 'loomy', name: 'Loomy', install: 'D:\\absent-loomy',
    version: {type: 'json', file: 'resources/loomy-build.json', field: 'version'},
    latest: {type: 'feed', url: 'https://example.test/latest.yml'},
    aheadNote: '官方公开源仍停在 0.9.x；本机 2.x 属另一条发布线'
  };
  // Detect a version without touching a real install: point at a fixture.
  const root = await mkdtemp(join(tmpdir(), 'client-updates-note-'));
  try {
    await mkdir(join(root, 'loomy', 'resources'), {recursive: true});
    await writeFile(join(root, 'loomy', 'resources', 'loomy-build.json'), JSON.stringify({version: '2.0.2'}));
    const result = await checkTarget({...aheadTarget, install: join(root, 'loomy')}, base, {
      fetchImpl: async () => new Response('version: 0.9.39\nfiles:\n  - url: x.exe\n', {status: 200})
    });
    assert.equal(result.status, 'ahead');
    assert.equal(result.compare, 'older');
    assert.match(result.note, /另一条发布线/);
    assert.doesNotMatch(result.note, /可能是官方撤回、灰度发布或源未同步/);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('a kernel-version comparison is labelled so "current" is not read as "product is current"', async () => {
  // CodeBuddy compares genieVersion and Trae compares tronBuildVersion; the API has
  // no product-version channel, so equal kernels cannot mean the product is current.
  const root = await mkdtemp(join(tmpdir(), 'client-updates-kernel-'));
  try {
    const app = join(root, 'codebuddy');
    await mkdir(join(app, 'resources', 'app'), {recursive: true});
    await writeFile(join(app, 'resources', 'app', 'product.json'), JSON.stringify({version: '1.122.1', genieVersion: '5.0.0'}));
    const result = await checkTarget({
      id: 'codebuddy-cn', name: 'CodeBuddy 国内版', install: app,
      version: {type: 'json', file: 'resources/app/product.json', field: 'version', apiField: 'genieVersion'},
      latest: {type: 'genie', base: 'https://example.test', platform: 'ide-win32-x64-user'},
      apiVersionLabel: 'genie 内核版本'
    }, {enabled: true}, {fetchImpl: async () => new Response(null, {status: 204})});
    assert.equal(result.status, 'current');
    assert.equal(result.apiVersion, '5.0.0');
    assert.equal(result.apiVersionLabel, 'genie 内核版本');

    // Without the label the field stays absent, so other targets are unaffected.
    const plain = await checkTarget({
      id: 'plain', name: 'Plain', install: app,
      version: {type: 'json', file: 'resources/app/product.json', field: 'version', apiField: 'genieVersion'},
      latest: {type: 'genie', base: 'https://example.test', platform: 'ide-win32-x64-user'}
    }, {enabled: true}, {fetchImpl: async () => new Response(null, {status: 204})});
    assert.equal(plain.apiVersionLabel, undefined);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('readInstalledVersion follows installFallbacks when a client moves its namespace', async () => {
  const root = await mkdtemp(join(tmpdir(), 'client-fallback-'));
  try {
    // OpenCode 2.2.3 moved from Programs/@opencodedesktop to Programs/ai.opencode.desktop.
    const moved = join(root, 'ai.opencode.desktop');
    await mkdir(join(moved, 'resources'), {recursive: true});
    await writeFile(join(moved, 'resources', 'app.asar'), syntheticAsar({version: '2.2.3'}));

    const resolved = await readInstalledVersion({
      install: join(root, '@opencodedesktop'), installFallbacks: [moved], version: {type: 'asar'}
    });
    assert.equal(resolved.installed, '2.2.3');
    assert.equal(resolved.path, moved);

    // The primary root still wins when it does have a version.
    const primary = join(root, '@opencodedesktop');
    await mkdir(join(primary, 'resources'), {recursive: true});
    await writeFile(join(primary, 'resources', 'app.asar'), syntheticAsar({version: '2.1.0'}));
    const preferred = await readInstalledVersion({install: primary, installFallbacks: [moved], version: {type: 'asar'}});
    assert.equal(preferred.installed, '2.1.0');
    assert.equal(preferred.path, primary);

    // Nothing anywhere: report the declared primary path and its error, not the fallback.
    const missing = await readInstalledVersion({
      install: join(root, 'absent'), installFallbacks: [join(root, 'also-absent')], version: {type: 'asar'}
    });
    assert.equal(missing.installed, '');
    assert.equal(missing.path, join(root, 'absent'));
    assert.match(missing.error, /ENOENT|not found/);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

const okJson = (body, status = 200) => async () => new Response(JSON.stringify(body), {status});
const textResp = (body, status = 200) => async () => new Response(body, {status});

test('fetchLatestVersion reads genie update API and treats 204 as current', async () => {
  const target = {latest: {type: 'genie', base: 'https://www.workbuddy.cn', platform: 'workbuddy-win32-x64-user'}};
  const found = await fetchLatestVersion(target, {
    installed: '5.8.3', apiVersion: '5.8.3',
    fetchImpl: okJson({version: '5.8.3.41334564', url: 'https://download.example/WorkBuddy.exe'})
  });
  assert.equal(found.latest, '5.8.3.41334564');
  assert.equal(found.source, 'genie_update_api');
  assert.equal(found.downloadUrl, 'https://download.example/WorkBuddy.exe');

  const current = await fetchLatestVersion(target, {
    installed: '4.12.1', apiVersion: '4.12.1',
    fetchImpl: async () => new Response(null, {status: 204})
  });
  assert.equal(current.latest, '4.12.1');

  await assert.rejects(fetchLatestVersion(target, {
    installed: '5.8.3', fetchImpl: async () => new Response('busy', {status: 500})
  }), /HTTP 500/);
});

test('fetchLatestVersion reads feeds, JSON APIs and GitHub tags with prefixes', async () => {
  const feed = await fetchLatestVersion(
    {latest: {type: 'feed', url: 'https://static.example/loomy/win/'}},
    {installed: '0.9.38', fetchImpl: textResp("version: 0.9.39\nfiles: []\n")}
  );
  assert.equal(feed.latest, '0.9.39');
  assert.equal(feed.source, 'electron_updater_feed');

  const json = await fetchLatestVersion(
    {latest: {type: 'json', url: 'https://opencode.test/latest', field: 'version'}},
    {installed: '2.0.31', fetchImpl: okJson({version: '2.0.32'})}
  );
  assert.equal(json.latest, '2.0.32');

  // cline/cline ships several product lines at once: the newest release overall
  // is the extension's v4.1.26, while the desktop app's newest is desktop-v0.0.48.
  // A prefixed target must pick its own line, not whatever shipped last.
  const github = await fetchLatestVersion(
    {latest: {type: 'github', repo: 'cline/cline', prefix: 'desktop-v', scanPrefix: true}},
    {installed: '0.0.45', fetchImpl: okJson([
      {tag_name: 'v4.1.26', html_url: 'https://github.com/cline/cline/releases/tag/v4.1.26'},
      {tag_name: 'desktop-v0.0.49', prerelease: true, html_url: 'https://github.com/x-pre'},
      {tag_name: 'desktop-v0.0.48', html_url: 'https://github.com/x'}
    ])}
  );
  assert.equal(github.latest, '0.0.48');
  assert.equal(github.source, 'github_releases');

  // Without scanPrefix the newest release wins even when a prefix is declared:
  // a repo can ship date-style tags that never carry the prefix, and walking
  // the list would then fall back to an older prefixed tag.
  const githubLatest = await fetchLatestVersion(
    {latest: {type: 'github', repo: 'netease-youdao/lobsterai', prefix: 'v'}},
    {installed: '2026.10.30', fetchImpl: okJson({tag_name: '2026.10.30', html_url: 'https://github.com/x'})}
  );
  assert.equal(githubLatest.latest, '2026.10.30');

  const none = await fetchLatestVersion({latest: {type: 'none'}}, {installed: '1.0.0'});
  assert.deepEqual(none, {latest: '', source: 'none'});
});

test('fetchLatestVersion reads official page patterns and the Trae manifest', async () => {
  const page = await fetchLatestVersion(
    {latest: {type: 'text', url: 'https://zcode.test/changelog', regex: 'font-mono text-sm">([0-9]+[.][0-9]+[.][0-9]+)</span>'}},
    {installed: '3.15.3', fetchImpl: textResp('<span class="font-mono text-sm">3.15.4</span>')}
  );
  assert.equal(page.latest, '3.15.4');
  assert.equal(page.source, 'official_page');

  const trae = await fetchLatestVersion(
    // mid/did 是本机设备指纹：这里显式注入，避免测试去读运行机器的 Trae 客户端状态
    // （CI runner 上没有 Trae CN，storage.json 必然 ENOENT）。身份读取本身由
    // 「trae update identity is read from the local client」与「a missing Trae client
    // state fails loudly」两条测试单独覆盖。
    {latest: {type: 'trae', url: 'https://api.trae.test/check_update', mid: 'm1', did: 'd1'}},
    {installed: '3.4.3', fetchImpl: okJson({data: {manifest: {win32: {version: '2.3.92182'}}}})}
  );
  assert.equal(trae.latest, '2.3.92182');
  assert.equal(trae.source, 'trae_update_api');

  await assert.rejects(fetchLatestVersion(
    {latest: {type: 'text', url: 'https://z.test', regex: 'v([0-9]+)'}},
    {installed: '1', fetchImpl: textResp('nothing here')}
  ), /pattern not found/);
});

test('checkTarget reports update/current/ahead/no_source/not_detected', async () => {
  const root = await mkdtemp(join(tmpdir(), 'client-target-'));
  try {
    const app = join(root, 'app');
    await mkdir(join(app, 'resources'), {recursive: true});
    await writeFile(join(app, 'resources', 'app.asar'), syntheticAsar({version: '0.4.4'}));
    const base = {enabled: true};
    const target = {
      id: 'qoder', name: 'Qoder', platform: 'qoder', install: app,
      version: {type: 'asar'}, latest: {type: 'feed', url: 'https://static.example/qoder'}
    };
    const updated = await checkTarget(target, base, {fetchImpl: textResp('version: 0.4.8\n')});
    assert.equal(updated.status, 'update_available');
    assert.equal(updated.installed, '0.4.4');
    assert.equal(updated.latest, '0.4.8');

    const same = await checkTarget(target, base, {fetchImpl: textResp('version: 0.4.4\n')});
    assert.equal(same.status, 'current');

    const ahead = await checkTarget(target, base, {fetchImpl: textResp('version: 0.4.1\n')});
    assert.equal(ahead.status, 'ahead');

    const noSource = await checkTarget({...target, latest: {type: 'none'}}, base, {fetchImpl: textResp('')});
    assert.equal(noSource.status, 'no_source');

    const failed = await checkTarget(target, base, {fetchImpl: async () => new Response('boom', {status: 503})});
    assert.equal(failed.status, 'error');
    assert.match(failed.error, /HTTP 503/);

    const missing = await checkTarget({...target, install: join(root, 'missing')}, base, {fetchImpl: textResp('')});
    assert.equal(missing.status, 'not_detected');
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('runClientUpdateCheck persists a summary and obeys the interval gate', async () => {
  const values = new Map();
  const service = {
    config: {value: {clientUpdates: {enabled: true, intervalHours: 24}}},
    ledger: {get: (k) => values.get(k), set: (k, v) => values.set(k, v)}
  };
  const root = await mkdtemp(join(tmpdir(), 'client-run-'));
  try {
    const app = join(root, 'app');
    await mkdir(join(app, 'resources'), {recursive: true});
    await writeFile(join(app, 'resources', 'app.asar'), syntheticAsar({version: '1.0.0'}));
    const targets = [
      {id: 'a', name: 'A', platform: 'a', install: app, version: {type: 'asar'}, latest: {type: 'feed', url: 'https://x.test/a'}},
      {id: 'b', name: 'B', platform: 'b', install: join(root, 'absent'), version: {type: 'asar'}, latest: {type: 'none'}},
      {id: 'c', name: 'C', platform: 'c', install: app, version: {type: 'asar'}, latest: {type: 'none'}, enabled: false}
    ];
    assert.equal(clientUpdateDue(service), true);
    const report = await runClientUpdateCheck(service, {
      targets,
      fetchImpl: textResp('version: 1.2.0\n')
    });
    assert.equal(report.status, 'ok');
    assert.equal(report.summary.total, 3);
    assert.equal(report.summary.update_available, 1);
    assert.equal(report.summary.not_detected, 1);
    assert.equal(report.summary.disabled, 1);
    assert.equal(values.get('client-updates').summary.update_available, 1);
    assert.equal(clientUpdateDue(service), false, 'fresh check must not run again inside the interval');
    assert.equal(clientUpdateDue(service, Date.now() + 25 * 3600000), true);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});

test('official changelog HTML and client update logs provide a latest version', async () => {
  const zcode = await fetchLatestVersion(
    {latest: {type: 'html', url: 'https://zcode.test/changelog', regex: 'font-mono[^>]*> *([0-9]+[.][0-9]+[.][0-9]+)'}},
    {installed: '3.15.1', fetchImpl: textResp('<span class="font-mono text-sm">3.15.3</span> 发布于 2026年10月13日')}
  );
  assert.equal(zcode.latest, '3.15.3');
  assert.equal(zcode.source, 'official_changelog');

  const dir = await mkdtemp(join(tmpdir(), 'client-log-'));
  try {
    const log = join(dir, 'main.log');
    await writeFile(log, [
      'Update for version 2.22.0 is not available (latest version: 2.22.0, downgrade is allowed).',
      'Update for version 2.24.0 is not available (latest version: 2.24.0, downgrade is allowed).'
    ].join('\n'));
    const antigravity = await fetchLatestVersion(
      {latest: {type: 'log', file: log, regex: 'latest version: ([0-9]+[.][0-9]+[.][0-9]+)'}},
      {installed: '2.24.0'}
    );
    assert.equal(antigravity.latest, '2.24.0', 'must take the newest (last) log entry');
    assert.equal(antigravity.source, 'client_update_log');
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('trae and codearts use their official update APIs', async () => {
  let seen = '';
  const trae = await fetchLatestVersion(
    {latest: {type: 'trae', url: 'https://api.trae.test/check_update', mid: 'm1', did: '1', branch: 'b', versionCode: '20250325', pid: 'p1', iid: 'i1'}},
    {installed: '3.4.3', apiVersion: '2.3.92182', fetchImpl: async (url) => { seen = String(url); return new Response(JSON.stringify({
      err_code: 0, data: {needUpdate: true, manifest: {win32: {version: '2.3.99999', urls: [{region: 'cn', url: 'https://cdn.test/win32', x64: 'https://cdn.test/setup.exe'}]}}}
    }), {status: 200}); }}
  );
  assert.match(seen, /appVersion=3\.4\.3/);
  assert.match(seen, /buildVersion=2\.3\.92182/);
  assert.equal(trae.latest, '2.3.99999');
  assert.equal(trae.source, 'trae_update_api');

  const codearts = await fetchLatestVersion(
    {latest: {type: 'codearts', url: 'https://ide.test/v1/release-info/latest', subProduct: 'ai', osType: 'windows'}},
    {installed: '26.9.902', fetchImpl: okJson({result: {version: '26.10.1', url: 'https://download.test/agent.exe'}})}
  );
  assert.equal(codearts.latest, '26.10.1');
  assert.equal(codearts.source, 'codearts_release_api');
});

// Trae 的 mid/did 是本机设备指纹，逐机不同：只从客户端自己的 storage.json 读，
// 并且复用 vendor 的 readTraeIdentity（它会用最新日志确认当前设备，而不是取第一个历史 ID）。
test('trae update identity is read from the local client instead of a baked-in value',async()=>{
  const root=await mkdtemp(join(tmpdir(),'trae-upd-'));
  try{
    const dir=join(root,'Trae CN','User','globalStorage');
    await mkdir(dir,{recursive:true});
    await writeFile(join(dir,'storage.json'),JSON.stringify({
      'telemetry.machineId':'machine-fixture',
      'iCubeAuthInfo://icube-dc:100000000000001':'fixture-key'
    }));
    const id=await traeUpdateIdentity({edition:'cn',roaming:root});
    assert.equal(id.mid,'machine-fixture');
    assert.equal(id.did,'100000000000001');
  }finally{await rm(root,{recursive:true,force:true});}
});

test('a missing Trae client state fails loudly instead of inventing an identity',async()=>{
  const root=await mkdtemp(join(tmpdir(),'trae-upd-'));
  try{
    await assert.rejects(()=>traeUpdateIdentity({edition:'cn',roaming:root}),/Trae 本机设备标识读取失败/);
  }finally{await rm(root,{recursive:true,force:true});}
});
