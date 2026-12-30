'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { run } = require('../../src/runner');
const u = require('../../src/updates');

const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
/** A kit's repository with v1.0, v1.9 and v1.10, and a clone at the wanted tag, as Get kits leaves it. */
function repo(at = 'v1.0') {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-up-')), origin = path.join(d, 'origin'), kit = path.join(d, 'kit');
  fs.mkdirSync(origin);
  git(origin, 'init', '-q', '-b', 'main');
  for (const [tag, msg] of [['v1.0', 'v1.0: tested set'], ['v1.9', 'v1.9: tested set\n\nNew since the last tag: steps.\nThe emulator has to be built again: tools/setup-linux.sh emu (macOS: tools/setup-macos.sh emu).\n\nkit: v1.9'],
    ['v1.10', 'v1.10: tested set\n\nNew since the last tag: chips. Nothing has to be built again.\n\nkit: v1.10']]) {
    fs.writeFileSync(path.join(origin, 'file.txt'), `${tag}\n`);
    git(origin, 'add', '.'); git(origin, 'commit', '-q', '-m', tag); git(origin, 'tag', '-a', tag, '-m', msg);
  }
  git(d, 'clone', '-q', origin, kit);
  if (at) git(kit, 'checkout', '-q', at);
  return { d, origin, kit, file: () => fs.readFileSync(path.join(kit, 'file.txt'), 'utf8').trim() };
}

test('newer: numbers, with and without v; nonsense is never newer', () => {
  assert.ok(u.newer('v1.10', 'v1.9') && u.newer('0.1.20', '0.1.19') && u.newer('v2', 'v1.99') && u.newer('1.0.1', '1.0'));
  for (const [a, b] of [['v1.9', 'v1.10'], ['v1.0', 'v1'], ['v1.1', 'v1.1'], [null, 'v1'], ['v2', undefined], ['v1.x', 'v1']]) assert.ok(!u.newer(a, b), `${a} ${b}`);
});

test('due: once a day, also after a clock that was wrong', () => {
  const now = Date.now();
  assert.ok(u.due(0) && u.due(undefined) && u.due(now - 25 * 3600e3, now) && u.due(now + 1e9, now));
  assert.ok(!u.due(now - 3600e3, now));
});

test('news and rebuild: what the tags say', () => {
  const amiga = 'v1.11: tested set\n\nNew since the last tag: chips shows it. For these, FS-UAE has to be built again: tools/setup-linux.sh fs-uae (macOS: tools/setup-macos.sh fs-uae).\n\nkit: v1.11';
  assert.match(u.news(amiga), /^chips shows it\. .*fs-uae\)\.$/);
  assert.deepStrictEqual(u.rebuild([amiga, amiga], 'linux'), ['fs-uae']);
  assert.deepStrictEqual(u.rebuild([amiga], 'darwin'), ['fs-uae']);
  assert.deepStrictEqual(u.rebuild(['New since v1: x.\nNothing has to be built again.', 'v1.0: tested set'], 'linux'), []);
  assert.deepStrictEqual(u.rebuild(['The compiler has to be built again.', amiga], 'linux'), ['']);
  assert.deepStrictEqual(u.rebuild(['It has to be built again: tools/setup-linux.sh x;rm'], 'linux'), ['x']);
  assert.strictEqual(u.news('v1.0: tested set'), '');
  assert.strictEqual(u.news('v2: t\nNew since the last tag: more\ncolours.\nTested on Linux.\nBuilt from these versions:\nkit: v2'), 'more colours.');
});

test('local and remote: a tag, commits after it, a copy in a project, no clone', async () => {
  const r = repo('v1.9');
  assert.deepStrictEqual(await u.local(r.kit, run), { tag: 'v1.9', ahead: 0 });
  assert.strictEqual(await u.remote(r.kit, run), 'v1.10');
  assert.strictEqual(await u.workbench(run, r.d, { url: r.origin }), '1.10');
  assert.strictEqual(await u.workbench(run, r.d, { url: path.join(r.d, 'none') }), null);
  git(r.kit, 'commit', '-q', '--allow-empty', '-m', 'mine');
  assert.deepStrictEqual(await u.local(r.kit, run), { tag: 'v1.9', ahead: 1 });
  fs.mkdirSync(path.join(r.kit, 'devkits/kit'), { recursive: true });
  assert.match((await u.local(path.join(r.kit, 'devkits/kit'), run)).reason, /inside another repository/);
  assert.match((await u.local(r.d, run)).reason, /not a git clone/);
});

test('update: to the newest tag, with the news and what to build of all versions between', async () => {
  const r = repo('v1.0');
  fs.mkdirSync(path.join(r.kit, 'opt')); fs.writeFileSync(path.join(r.kit, 'opt/tool'), 'built');
  const x = await u.update(r.kit, run, { platform: 'linux' });
  assert.deepStrictEqual([x.ok, x.from, x.to, x.rebuild, x.news.map((n) => n.tag)], [true, 'v1.0', 'v1.10', ['emu'], ['v1.10', 'v1.9']]);
  assert.strictEqual(r.file(), 'v1.10');
  assert.strictEqual(fs.readFileSync(path.join(r.kit, 'opt/tool'), 'utf8'), 'built');
  assert.deepStrictEqual((await u.update(r.kit, run)).news, []);                   // again: nothing to do
});

test('update: a branch goes forward and stays a branch', async () => {
  const r = repo(null);
  git(r.kit, 'reset', '-q', '--hard', 'v1.0');
  assert.ok((await u.update(r.kit, run)).ok);
  assert.strictEqual(git(r.kit, 'symbolic-ref', '--short', 'HEAD').trim(), 'main');
  assert.strictEqual(r.file(), 'v1.10');
});

test('update: own changes, own commits and files in the way are left alone', async () => {
  let r = repo('v1.0');
  fs.writeFileSync(path.join(r.kit, 'file.txt'), 'mine\n');
  assert.match((await u.update(r.kit, run)).reason, /you have changed file\.txt/);
  assert.strictEqual(r.file(), 'mine');
  git(r.kit, 'commit', '-q', '-am', 'mine');
  assert.match((await u.update(r.kit, run)).reason, /commits that v1\.10 does not have/);
  assert.strictEqual(r.file(), 'mine');
  r = repo('v1.0');
  fs.writeFileSync(path.join(r.origin, 'new.txt'), 'theirs'); git(r.origin, 'add', '.'); git(r.origin, 'commit', '-q', '-m', 'n'); git(r.origin, 'tag', 'v1.11');
  fs.writeFileSync(path.join(r.kit, 'new.txt'), 'mine');
  assert.strictEqual((await u.update(r.kit, run)).ok, false);
  assert.strictEqual(fs.readFileSync(path.join(r.kit, 'new.txt'), 'utf8'), 'mine');
  assert.strictEqual(r.file(), 'v1.0');
});

test('rebuildCommand: the parts one after another', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-up-'));
  fs.writeFileSync(path.join(d, 'setup.sh'), '#!/bin/sh\n');
  assert.strictEqual(u.rebuildCommand({ name: 'T', setup: { linux: 'setup.sh' } }, d, ['a', 'b'], 'linux').command, "sh 'setup.sh' a && sh 'setup.sh' b");
  assert.strictEqual(u.rebuildCommand({ name: 'T', setup: { linux: 'setup.sh' } }, d, [''], 'linux').command, "sh 'setup.sh'");
});

test('download: only with the right checksum', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-up-')), data = Buffer.from('package');
  const sum = crypto.createHash('sha256').update(data).digest('hex');
  const get = (sums) => async (url) => (/SHA256SUMS$/.test(url) ? new Response(sums) : /0\.1\.20\/retro-workbench-0\.1\.20\.vsix$/.test(url) ? new Response(data) : new Response('', { status: 404 }));
  const f = await u.download('0.1.20', d, { get: get(`${sum}  retro-workbench-0.1.20.vsix\n`) });
  assert.deepStrictEqual(fs.readFileSync(f), data);
  fs.unlinkSync(f);
  await assert.rejects(u.download('0.1.20', d, { get: get(`${'0'.repeat(64)}  retro-workbench-0.1.20.vsix\n`) }), /checksum/);
  await assert.rejects(u.download('0.1.20', d, { get: get('') }), /checksum/);
  await assert.rejects(u.download('0.1.21', d, { get: get(`${sum}  retro-workbench-0.1.21.vsix\n`) }), /404/);
  await assert.rejects(u.download('../x', d), /no version/);
  assert.deepStrictEqual(fs.readdirSync(d), []);
});
