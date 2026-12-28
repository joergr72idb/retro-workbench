'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const kits = require('../../src/kits');

const good = () => ({
  retrokit: '0.1', kit: 'development-kit-x', machine: 'x', name: 'X', setup: { linux: 'tools/setup-linux.sh' },
  program: { formats: ['prg'], give_as: { variable: 'PROGRAM', value: '{file}' } },
  commands: { check: 'make check', build: 'make', run: 'make run PROGRAM={file}', shot: 'make shot PROGRAM={file} SHOT_MS={ms} KEYS={keys}' },
  shot: { outputs: ['build/shot.png', 'build/shot.txt', 'build/shot-NAME.png (shot NAME in KEYS)'], shot_ms: { variable: 'SHOT_MS' } },
});

function tmpdir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-')); }
function writeKit(base, name, desc) {
  fs.mkdirSync(path.join(base, name), { recursive: true });
  fs.writeFileSync(path.join(base, name, 'retrokit.json'), typeof desc === 'string' ? desc : JSON.stringify(desc));
}

test('a complete description has no problems', () => assert.deepStrictEqual(kits.validate(good()), []));

test('each required field is reported when missing', () => {
  for (const keys of kits.REQUIRED) {
    const d = good();
    let o = d; for (const k of keys.slice(0, -1)) o = o[k];
    delete o[keys[keys.length - 1]];
    assert.ok(kits.validate(d).includes(`missing ${keys.join('.')}`), keys.join('.'));
  }
});

test('another major format version is refused', () => {
  assert.match(kits.validate({ ...good(), retrokit: '1.0' }).join(), /format 1.0/);
  assert.deepStrictEqual(kits.validate({ ...good(), retrokit: '0.2' }), []);
});

test('shell quoting keeps every value one word', () => {
  assert.strictEqual(kits.shq('/a/b.prg'), '/a/b.prg');
  assert.strictEqual(kits.shq(''), "''");
  assert.strictEqual(kits.shq("wait 500ms; type it's\\n"), "'wait 500ms; type it'\\''s\\n'");
  assert.strictEqual(kits.shq('$(rm x)'), "'$(rm x)'");
});

test('fill puts quoted values into a template and refuses missing ones', () => {
  assert.strictEqual(kits.fill(good().commands.shot, { file: '/p/my game.prg', ms: 8000, keys: '' }),
    "make shot PROGRAM='/p/my game.prg' SHOT_MS=8000 KEYS=''");
  assert.throws(() => kits.fill(good().commands.run, {}), /no value for \{file\}/);
  assert.deepStrictEqual(kits.placeholders(good().commands.shot), ['file', 'ms', 'keys']);
});

test('shotFiles keeps plain paths only', () => {
  assert.deepStrictEqual(kits.shotFiles(good()), ['build/shot.png', 'build/shot.txt']);
});

test('findKits: first kit per machine wins, broken and shadowed ones are kept apart', () => {
  const a = tmpdir(), b = tmpdir();
  writeKit(a, 'kit-x', good());
  writeKit(a, 'kit-bad', '{ not json');
  writeKit(a, 'kit-old', { ...good(), machine: 'y', retrokit: '2.0' });
  writeKit(b, 'kit-x2', good());
  writeKit(b, 'kit-z', { ...good(), machine: 'z' });
  fs.mkdirSync(path.join(a, 'no-kit'));
  fs.symlinkSync(path.join(a, 'kit-x'), path.join(b, 'link-to-x'));
  const r = kits.findKits([a, b, path.join(a, 'missing')]);
  assert.deepStrictEqual(r.kits.map((k) => path.basename(k.dir)), ['kit-x', 'kit-z']);
  assert.deepStrictEqual(r.shadowed.map((k) => path.basename(k.dir)), ['kit-x2']);
  assert.deepStrictEqual(r.broken.map((k) => path.basename(k.dir)).sort(), ['kit-bad', 'kit-old']);
});

test('findKits: kits linked into a devkits/ folder are found; broken links and links to files are not', () => {
  const kitsHome = tmpdir(), project = tmpdir();
  writeKit(kitsHome, 'kit-x', good());
  writeKit(kitsHome, 'kit-z', { ...good(), machine: 'z' });
  const devkits = path.join(project, 'devkits');
  fs.mkdirSync(devkits);
  fs.symlinkSync(path.join(kitsHome, 'kit-x'), path.join(devkits, 'kit-x'));
  fs.symlinkSync(path.relative(devkits, path.join(kitsHome, 'kit-z')), path.join(devkits, 'kit-z'));   // relative, as ln -s ../../ makes
  fs.symlinkSync(path.join(kitsHome, 'gone'), path.join(devkits, 'broken'));
  fs.symlinkSync(path.join(kitsHome, 'kit-x', 'retrokit.json'), path.join(devkits, 'a-file'));
  const r = kits.findKits([devkits]);
  assert.deepStrictEqual(r.kits.map((k) => k.desc.machine), ['x', 'z']);
  assert.deepStrictEqual(r.kits.map((k) => k.dir), [fs.realpathSync(path.join(kitsHome, 'kit-x')), fs.realpathSync(path.join(kitsHome, 'kit-z'))]);
  assert.deepStrictEqual([r.shadowed.length, r.broken.length], [0, 0]);
});

// the eight real kits, when this repository sits next to them
const family = path.resolve(__dirname, '../../../..');
const real = fs.readdirSync(family).filter((n) => n.startsWith('development-kit-'));
test('the real kits next to this repository are all importable', { skip: real.length === 0 && 'no kits next to the repository' }, () => {
  const r = kits.findKits([family]);
  assert.deepStrictEqual(r.broken.map((k) => `${k.dir}: ${k.problems}`), []);
  assert.strictEqual(r.kits.length, real.length);
  for (const k of r.kits) {
    assert.deepStrictEqual(kits.placeholders(k.desc.commands.shot).sort(), ['file', 'keys', 'ms'], k.desc.kit);
    assert.ok(kits.shotFiles(k.desc).includes('build/shot.png'), k.desc.kit);
    assert.ok(kits.shotFiles(k.desc).includes('build/shot.txt'), k.desc.kit);
  }
});

test('commands.disk needs disk.extension and {image}', () => {
  const d = good();
  d.commands.disk = 'make disk PROGRAM={file} IMAGE={image}';
  assert.match(kits.validate(d).join(), /commands.disk needs disk.extension/);
  d.disk = { format: 'd64', extension: '.d64' };
  assert.deepStrictEqual(kits.validate(d), []);
  d.commands.disk = 'make disk PROGRAM={file}';
  assert.match(kits.validate(d).join(), /must use \{image\}/);
});

test('the nine kits\' own retrokit.json files are valid, each with a disk image', () => {
  const family = path.resolve(__dirname, '../../../..');
  const found = fs.readdirSync(family).filter((n) => n.startsWith('development-kit-') && fs.existsSync(path.join(family, n, 'retrokit.json')));
  if (!found.length) return;   // another computer without the kits next to the workbench
  for (const n of found) {
    const desc = JSON.parse(fs.readFileSync(path.join(family, n, 'retrokit.json'), 'utf8'));
    assert.deepStrictEqual(kits.validate(desc), [], n);
    assert.ok(desc.commands.disk && desc.disk && desc.disk.extension, `${n}: no disk image`);
  }
});

test('a kit with make new carries the same template core as the workbench (tools/sync-template.sh)', () => {
  const family = path.resolve(__dirname, '../../../..');
  const master = path.resolve(__dirname, '../../../template/core');
  const files = fs.readdirSync(master).sort();
  const found = fs.readdirSync(family).filter((n) => n.startsWith('development-kit-') && fs.existsSync(path.join(family, n, 'retrokit.json')));
  for (const n of found) {
    const desc = JSON.parse(fs.readFileSync(path.join(family, n, 'retrokit.json'), 'utf8'));
    if (!desc.commands.new) continue;
    const core = path.join(family, n, desc.template.core);
    assert.deepStrictEqual(fs.readdirSync(core).sort(), files, `${n}: files in ${desc.template.core}`);
    for (const f of files)
      assert.ok(fs.readFileSync(path.join(core, f)).equals(fs.readFileSync(path.join(master, f))), `${n}: ${desc.template.core}/${f} differs - tools/sync-template.sh`);
    assert.ok(fs.existsSync(path.join(family, n, desc.template.machine, 'Makefile')), `${n}: no ${desc.template.machine}/Makefile`);
    assert.ok(fs.readFileSync(path.join(core, '..', 'update-core.sh')).equals(fs.readFileSync(path.join(master, '..', 'update-core.sh'))), `${n}: template/update-core.sh differs - tools/sync-template.sh`);
  }
});

test('update-core.sh: an unchanged older retro_platform.h is replaced, a changed one kept with a note', () => {
  const { execFileSync, spawnSync } = require('child_process');
  const repo = path.resolve(__dirname, '../../..');
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { stdio: ['ignore', 'pipe', 'ignore'] });
  const now = fs.readFileSync(path.join(repo, 'template/core/retro_platform.h'));
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'rwb-core-'));
  const file = path.join(dir, 'retro_platform.h');
  const run = () => spawnSync('sh', [path.join(repo, 'template/update-core.sh'), dir], { encoding: 'utf8' });
  let commits = [];
  try { commits = git('log', '--format=%h', '--', 'template/core/retro_platform.h').toString().split('\n').filter(Boolean); } catch (e) { /* no git here */ }
  for (const c of commits) {             // every version that was ever released
    const old = git('show', `${c}:template/core/retro_platform.h`);
    fs.writeFileSync(file, old);
    assert.strictEqual(run().status, 0);
    assert.ok(fs.readFileSync(file).equals(now), `the version of ${c} is not known: add its cksum to template/update-core.sh`);
  }
  fs.writeFileSync(file, '/* mine */\n');
  assert.match(run().stderr, /changed by hand: kept/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), '/* mine */\n');
  fs.rmSync(dir, { recursive: true });
});

test('commands.new needs {dir} and the template paths', () => {
  const base = { retrokit: '0.1', kit: 'k', machine: 'm', commands: { build: 'make', new: 'make new' } };
  const p = kits.validate(base);
  assert.ok(p.some((x) => /\{dir\}/.test(x)), p.join('; '));
  assert.ok(p.some((x) => /template\.creates/.test(x)), p.join('; '));
  const ok = { ...base, commands: { build: 'make', new: 'make new DIR={dir}' },
    template: { core: 'template/core', machine: 'template/platforms/m', creates: 'platforms/m', program: 'make -s program' } };
  assert.ok(!kits.validate(ok).some((x) => /new|template/.test(x)), kits.validate(ok).join('; '));
});
