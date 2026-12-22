'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const v = require('../../src/versions');
const panel = require('../../src/panel');

const family = path.resolve(__dirname, '../../../..');
const MASTER = path.resolve(__dirname, '../../../kits/tools/versions.sh');
const kitDirs = () => fs.readdirSync(family).filter((d) => d.startsWith('development-kit-') && fs.existsSync(path.join(family, d, 'retrokit.json')));

test('parse: "name: version" lines, the rest left out', () => {
  assert.deepStrictEqual(v.parse('kit: c4c3308\ncc65: V2.19-3959-geebf54af5\n\nmake: Leaving directory\nsQLux: 2.0.0-rc4 (patched)  \n'), [
    { name: 'kit', version: 'c4c3308' },
    { name: 'cc65', version: 'V2.19-3959-geebf54af5' },
    { name: 'make', version: 'Leaving directory' },
    { name: 'sQLux', version: '2.0.0-rc4 (patched)' },
  ]);
  assert.deepStrictEqual(v.parse(''), []);
  assert.deepStrictEqual(v.parse(undefined), []);
});

test('notes: only the note lines of make check', () => {
  const out = 'ok        SDCC\nnote      SDCC 4.6.0 here, the kit was tested with 4.5.0: builds and shots may differ\nMISSING   x\nthe kit is ready\n';
  assert.deepStrictEqual(v.notes(out), ['SDCC 4.6.0 here, the kit was tested with 4.5.0: builds and shots may differ']);
  assert.deepStrictEqual(v.notes('ok  SDCC 4.5.0 (the tested version)\n'), []);
});

test('summary: one shortened line', () => {
  const list = [{ name: 'kit', version: 'abc' }, { name: 'cc65', version: 'V2.19' }];
  assert.strictEqual(v.summary(list), 'kit abc · cc65 V2.19');
  assert.strictEqual(v.summary(list, 10), 'kit abc ·…');
});

test('versions.sh: git checkouts, versioned folders and downloads, NAME=COMMAND, moving tags left out', () => {
  const k = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-ver-'));
  const git = (dir, ...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  fs.mkdirSync(path.join(k, 'tools')); fs.copyFileSync(MASTER, path.join(k, 'tools', 'versions.sh'));
  const repo = path.join(k, 'src', 'tool');
  fs.mkdirSync(repo, { recursive: true });
  git(repo, 'init', '-q'); fs.writeFileSync(path.join(repo, 'a'), '1'); git(repo, 'add', 'a'); git(repo, 'commit', '-qm', 'x');
  git(repo, 'tag', 'v1.2'); git(repo, 'tag', 'latest');
  fs.mkdirSync(path.join(k, 'src', 'fuse-1.6.0'));
  fs.mkdirSync(path.join(k, 'src', 'dl'));
  fs.writeFileSync(path.join(k, 'src', 'dl', 'z88dk-src-2.5.tgz'), '');
  fs.writeFileSync(path.join(k, 'src', 'dl', 'NDK3.2.lha'), '');          // no version after a dash: not listed
  const out = execFileSync('sh', [path.join(k, 'tools', 'versions.sh'), 'Hatari=echo Hatari v2.6.1 - emulator', 'gone=false'], { encoding: 'utf8' });
  assert.deepStrictEqual(v.parse(out), [
    { name: 'fuse', version: '1.6.0' },
    { name: 'tool', version: 'v1.2' },
    { name: 'z88dk', version: '2.5' },
    { name: 'Hatari', version: '2.6.1' },
    { name: 'gone', version: 'not found' },
  ]);
  fs.writeFileSync(path.join(repo, 'a'), '2');                              // the kit's patch applied
  assert.match(execFileSync('sh', [path.join(k, 'tools', 'versions.sh')], { encoding: 'utf8' }), /^tool: v1\.2 \(patched\)$/m);
  fs.rmSync(k, { recursive: true, force: true });
});

test('every kit here: commands.versions, the same versions.sh, a kit line and its parts', () => {
  const master = fs.readFileSync(MASTER, 'utf8');
  for (const d of kitDirs()) {
    const dir = path.join(family, d);
    const desc = JSON.parse(fs.readFileSync(path.join(dir, 'retrokit.json'), 'utf8'));
    assert.strictEqual(desc.commands.versions, 'make -s versions', d);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'tools', 'versions.sh'), 'utf8'), master, `${d}: tools/versions.sh differs from kits/tools/versions.sh`);
    if (!fs.existsSync(path.join(dir, 'src'))) continue;                   // not set up here
    const list = v.parse(execFileSync('make', ['-s', 'versions'], { cwd: dir, encoding: 'utf8' }));
    assert.strictEqual(list[0].name, 'kit', d);
    assert.ok(list.length >= 3, `${d}: ${JSON.stringify(list)}`);
    assert.ok(!list.some((x) => x.version === 'not found'), `${d}: ${JSON.stringify(list)}`);
  }
});

test('panel: notes and the versions under the card, escaped', () => {
  const html = panel.html([{ machine: 'cpc', name: 'CPC', state: 'ok', png: '/x.png',
    versions: [{ name: 'SDCC', version: '4.5.0' }, { name: 'rasm', version: 'v3.3.3 <b>' }], notes: ['SDCC 4.6.0 here, tested with 4.5.0'] }]);
  assert.match(html, /<div class="note">SDCC 4\.6\.0 here, tested with 4\.5\.0<\/div>/);
  assert.match(html, /<summary>Versions on this computer<\/summary><pre>SDCC: 4\.5\.0\nrasm: v3\.3\.3 &lt;b&gt;<\/pre>/);
  assert.doesNotMatch(panel.html([{ machine: 'c64', name: 'C64', state: 'ok' }]), /Versions on this computer/);
});
