'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const g = require('../../src/getkits');
const { run } = require('../../src/runner');

const family = path.resolve(__dirname, '../../../..');

test('catalogue: nine kits, each machine once, the URLs of the kits here', () => {
  assert.strictEqual(g.CATALOG.length, 9);
  assert.strictEqual(new Set(g.CATALOG.map((e) => e.machine)).size, 9);
  for (const e of g.CATALOG) {
    const dir = path.join(family, e.folder);
    if (!fs.existsSync(dir)) continue;
    const desc = JSON.parse(fs.readFileSync(path.join(dir, 'retrokit.json'), 'utf8'));
    assert.strictEqual(desc.machine, e.machine, e.folder);
    const origin = execFileSync('git', ['-C', dir, 'remote', 'get-url', 'origin'], { encoding: 'utf8' }).trim();
    assert.strictEqual(origin, e.url, e.folder);
  }
});

test('plan: kits here, free folders, a folder in the way', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-gk-'));
  fs.mkdirSync(path.join(dir, g.CATALOG[1].folder));                 // c64: a folder that is no kit
  const p = g.plan(g.CATALOG, [{ desc: { machine: 'atari-xl' }, dir: '/kits/xl' }], dir);
  assert.strictEqual(p[0].have, '/kits/xl');
  assert.match(p[1].blocked, /exists and is no kit/);
  assert.strictEqual(p[2].blocked, null);
  assert.strictEqual(p[2].target, path.join(dir, 'development-kit-apple2-and-fujinet'));
});

test('clone: a local kit repository, and a wrong URL fails without asking', async () => {
  const src = path.join(family, 'development-kit-zx-spectrum-and-spectranet');
  if (!fs.existsSync(path.join(src, '.git'))) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-gk-'));
  const r = await g.clone({ run, entries: [
    { machine: 'zx-spectrum', url: src, target: path.join(dir, 'zx kit') },
    { machine: 'nope', url: path.join(dir, 'no-such-repo'), target: path.join(dir, 'nope') },
  ] });
  assert.deepStrictEqual(r.map((x) => x.ok), [true, false]);
  assert.ok(fs.existsSync(path.join(dir, 'zx kit', 'retrokit.json')));
});

test('setupScript: per system, sh or bash by the first line, reasons', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-gk-'));
  fs.mkdirSync(path.join(dir, 'tools'));
  fs.writeFileSync(path.join(dir, 'tools/setup-linux.sh'), '#!/bin/bash\necho hi\n');
  const desc = { name: 'Test', setup: { linux: 'tools/setup-linux.sh', macos: null } };
  assert.strictEqual(g.setupScript(desc, dir, 'linux').command, "bash 'tools/setup-linux.sh'");
  assert.match(g.setupScript(desc, dir, 'darwin').reason, /no setup for macOS/);
  assert.match(g.setupScript(desc, dir, 'win32').reason, /WSL2/);
  assert.match(g.setupScript({ name: 'T', setup: { linux: 'x.sh' } }, dir, 'linux').reason, /missing/);
  for (const e of g.CATALOG) {                                       // every kit here has one for Linux
    const kd = path.join(family, e.folder);
    if (!fs.existsSync(kd)) continue;
    const s = g.setupScript(JSON.parse(fs.readFileSync(path.join(kd, 'retrokit.json'), 'utf8')), kd, 'linux');
    assert.ok(s.command, `${e.folder}: ${s.reason}`);
  }
});

test('setupShell: one after another, a failed one is named, the terminal waits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-gk-'));
  fs.mkdirSync(path.join(dir, 'ok kit'));
  const script = g.setupShell([
    { name: 'Good', dir: path.join(dir, 'ok kit'), command: 'echo built > done.txt' },
    { name: 'Bad', dir, command: 'echo "  sudo apt install libfoo-dev"; exit 1' },
  ]);
  const outp = execFileSync('/bin/sh', ['-c', script], { input: '\n', encoding: 'utf8' });
  assert.ok(fs.existsSync(path.join(dir, 'ok kit', 'done.txt')));
  assert.match(outp, /sudo apt install libfoo-dev/);
  assert.match(outp, /setup stopped for:\n  Bad \(exit 1\)/);
  assert.match(outp, /Press Enter/);
});
