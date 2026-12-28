'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const R = require('../../src/report');

const ME = { home: '/home/annasmith', user: 'annasmith', host: 'annas-laptop.local' };

test('personal things are taken out, the technical ones stay', () => {
  const c = (t) => R.clean(t, ME);
  assert.strictEqual(c('/home/annasmith/retro/game$ make'), '~/retro/game$ make');
  assert.strictEqual(c('cp /mnt/c/Users/Anna/x.vsix; C:\\Users\\Anna\\y; /Users/bob/z; /home/bob/z'), 'cp /mnt/c/Users/<user>/x.vsix; C:\\Users\\<user>\\y; /Users/<user>/z; /home/<user>/z');
  assert.strictEqual(c('annasmith@annas-laptop: anna@example.org'), '<user>@<computer>: <mail>');
  assert.strictEqual(c('server 192.168.17.158:6502, 127.0.0.1:8080, 0.0.0.0'), 'server <address>:6502, 127.0.0.1:8080, 0.0.0.0');
  assert.strictEqual(c('m4://10.0.0.7/x http://me:pw@host/ password=abc "token": "x y"'), 'm4://<address>/x http://<login>@host/ password=<hidden> "token": <hidden>');
  assert.strictEqual(c('connect to SSID "My Home"\nSSID=My Home 5G\nssid: \'x\' ok\nBSSID: a4:b1'), 'connect to SSID "<hidden>"\nSSID=<hidden>\nssid: "<hidden>" ok\nBSSID: <hidden>');
  assert.strictEqual(c('cc65 V2.19-3959-geebf54af5, Fuse 1.6.0, keys: SPACE, core/main.c:12'), 'cc65 V2.19-3959-geebf54af5, Fuse 1.6.0, keys: SPACE, core/main.c:12');
  assert.strictEqual(c('\x1b[31mred\x1b[0m\n10%\r20%\rdone\r\n'), 'red\ndone\n');
  assert.strictEqual(R.clean('root and user stay', { home: '/root', user: 'root', host: 'user' }), 'root and user stay');
});

test('the output is remembered, only its end', () => {
  const seen = [];
  const o = R.recorder({ append: (s) => seen.push(s), appendLine: (s) => seen.push(`${s}\n`), show() {}, dispose() {} });
  o.append('a'); o.appendLine('b');
  assert.strictEqual(o.last(), 'ab\n');
  for (let i = 0; i < 50; i++) o.appendLine('x'.repeat(10000));
  o.append('end');
  assert.ok(o.last().length <= 200 * 1024 && o.last().endsWith('end'));
  assert.strictEqual(seen.length, 53);
  assert.strictEqual(R.tail('1\n2\n3\n4\n', 2), '... (2 lines before)\n3\n4');
});

test('the report and its zip: the newest logs, every part, readable by other programs', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-report-'));
  try {
    const kit = path.join(d, 'kit');
    fs.mkdirSync(path.join(kit, 'build', 'logs'), { recursive: true });
    ['old', 'mid', 'new'].forEach((n, i) => { const f = path.join(kit, 'build', 'logs', `${n}.log`); fs.writeFileSync(f, `${n} failed\n`); fs.utimesSync(f, 1000 + i, 1000 + i); });
    assert.deepStrictEqual(R.logs(kit).map((l) => l.name), ['new.log', 'mid.log']);
    assert.deepStrictEqual(R.logs(path.join(d, 'none')), []);
    const md = R.markdown({ what: 'It stops.', when: 'now', rows: [['Workbench', '0.1.3']], kits: [{ name: 'C64 kit', machine: 'c64', state: 'not ready', versions: 'kit v1.3', notes: ['old SDCC'] }],
      check: { title: 'make check (C64 kit)', text: 'missing  sdl2' }, logs: R.logs(kit), shots: [{ name: 'C64', detail: 'shot failed', text: 'READY.', picture: 'shot-c64.png' }], project: '{}', output: 'has ``` in it' });
    for (const part of ['It stops.', '- Workbench: 0.1.3', '**C64 kit** (c64): not ready - kit v1.3', 'note: old SDCC', 'missing  sdl2', 'new failed', 'READY.', 'shot-c64.png', '````text\nhas ``` in it\n````']) assert.ok(md.includes(part), part);
    const r = path.join(d, 'problem-c64');
    fs.mkdirSync(r);
    fs.writeFileSync(path.join(r, 'a.png'), Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * i) & 255)));
    fs.writeFileSync(path.join(r, 'report.md'), md);
    const z = R.pack(r);
    const out = execFileSync('python3', ['-I', '-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1])\nprint(z.testzip(), z.namelist())\nsys.stdout.write(z.read("problem-c64/report.md").decode())', z], { encoding: 'utf8' });
    assert.strictEqual(out, `None ['problem-c64/report.md', 'problem-c64/a.png']\n${md}`);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
