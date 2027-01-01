'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const L = require('../../src/lines');

// a program: print (lines 6-20), found (22-26), main with found built into it, then a library function
const ROWS = L.parse('840 ../../core/main.c:7\n848 ../../core/main.c:11\n8CB ../../core/main.c:24\n8D9 ../../core/main.c:25\n8EB ../../core/main.c:30\n900 ../../core/main.c:24\n908 platform.c:9\n920 -\nrubbish\n');
const NAMES = new Map([['_print', 0x840], ['_found', 0x8CB], ['_main', 0x8EB], ['_rp_init', 0x908], ['_libcall', 0x915]]);

test('at: the last line that begins at or below an address', () => {
  assert.strictEqual(ROWS.length, 8);
  assert.deepStrictEqual(L.at(ROWS, 0x840, NAMES), { file: '../../core/main.c', line: 7 });
  assert.deepStrictEqual(L.at(ROWS, 0x8E0, NAMES), { file: '../../core/main.c', line: 25 });
  assert.deepStrictEqual(L.at(ROWS, 0x90A, NAMES), { file: 'platform.c', line: 9 });
  assert.strictEqual(L.at(ROWS, 0x83F, NAMES), null, 'before the program');
  assert.strictEqual(L.at(ROWS, 0x916, NAMES), null, 'a library function behind the last line');
  assert.strictEqual(L.at(ROWS, 0x921, NAMES), null, 'the end');
  assert.strictEqual(L.at(null, 0x840, NAMES), null);
});

test('typed and find: a C line, the next one with code, one address per piece', () => {
  assert.deepStrictEqual(L.typed(' main.c:24 '), { file: 'main.c', line: 24 });
  assert.deepStrictEqual(L.typed('core/main.c: 24'), { file: 'core/main.c', line: 24 });
  for (const t of ['main', 'score+2', '$2000', 'C:0840', 'main.c', '1000:0024']) assert.strictEqual(L.typed(t), null, t);
  assert.deepStrictEqual(L.find(ROWS, NAMES, L.typed('main.c:24')), { file: '../../core/main.c', line: 24, addrs: [0x8CB, 0x900] });
  assert.strictEqual(L.find(ROWS, NAMES, L.typed('core/main.c:22')).line, 24, 'a line without code');
  assert.strictEqual(L.find(ROWS, NAMES, L.typed('ain.c:24')), null, 'whole file names only');
  assert.strictEqual(L.find(ROWS, NAMES, L.typed('main.c:31')), null);
  assert.deepStrictEqual(L.place(ROWS, 0x1000)[0], { addr: 0x1840, file: '../../core/main.c', line: 7 });
});

test('find: every separate piece of a line, as GCC spreads it', () => {
  // main with hit built into its loop: line 10 is prepared at 134, runs at 14E; 1B2 is hit itself
  const rows = L.parse('12E m/main.c:22\n134 m/main.c:10\n13A m/main.c:24\n146 m/main.c:22\n14E m/main.c:23\n14E m/main.c:10\n150 m/main.c:10\n15E m/main.c:11\n188 m/main.c:22\n1B2 m/main.c:9\n1B2 m/main.c:10\n1C8 -\n');
  const names = new Map([['_main', 0x110], ['_hit', 0x1B2]]);
  assert.deepStrictEqual(L.find(rows, names, L.typed('main.c:10')).addrs, [0x134, 0x14E, 0x1B2]);
  assert.deepStrictEqual(L.find(rows, names, L.typed('main.c:22')).addrs, [0x12E, 0x146, 0x188], 'a loop: in front of it and in every round');
});

test('locate: beside the names, in build/, never one from an older build', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-lines-'));
  fs.mkdirSync(path.join(d, 'build/ql'), { recursive: true });
  const f = (n) => { const p = path.join(d, n); fs.writeFileSync(p, ''); return p; };
  const program = f('game.prg'), names = f('build/game.lbl');
  assert.strictEqual(L.locate(program, names), null);
  const lines = f('build/game.lines');
  assert.strictEqual(L.locate(program, names), lines);
  assert.strictEqual(L.locate(f('build/ql/game'), f('build/ql/game.MAP')), path.join(d, 'build/ql/../game.lines'), 'the QL: one folder up');
  fs.utimesSync(lines, new Date(Date.now() - 60000), new Date(Date.now() - 60000));
  assert.strictEqual(L.locate(program, names), null, 'older than the names');
  fs.rmSync(d, { recursive: true });
});

test('clines.py is the same in every kit with an inspector', () => {
  const family = path.join(__dirname, '../../../..'), master = fs.readFileSync(path.join(__dirname, '../../../kits/tools/clines.py'), 'utf8');
  for (const k of fs.readdirSync(family).filter((d) => d.startsWith('development-kit-') && fs.existsSync(path.join(family, d, 'retrokit.json')))) {
    if (!JSON.parse(fs.readFileSync(path.join(family, k, 'retrokit.json'), 'utf8')).mcp) continue;     // the lines are for it
    assert.strictEqual(fs.readFileSync(path.join(family, k, 'tools/clines.py'), 'utf8'), master, k);
  }
});

test('clines.py: cc65, SDCC and z88dk files; a bad one leaves no lines and no error code', () => {
  const tool = path.join(__dirname, '../../../kits/tools/clines.py');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-clines-')), out = path.join(d, 'x.lines');
  const go = (kind, text, ...more) => {
    fs.writeFileSync(path.join(d, 'in'), text);
    execFileSync('python3', ['-I', tool, kind, out, path.join(d, 'in'), ...more], { stdio: 'pipe' });
    return fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null;
  };
  assert.strictEqual(go('cc65', 'file\tid=2,name="../../core/main.c",size=7\nseg\tid=0,name="CODE",start=0x000840\nspan\tid=0,seg=0,start=0,size=8\nspan\tid=1,seg=0,start=8,size=4\nspan\tid=2,seg=0,start=20,size=1\n'
    + 'line\tid=1,file=2,line=7,type=1,span=0\nline\tid=2,file=2,line=9,type=1,span=1+2\nline\tid=3,file=2,line=8,type=1\nline\tid=4,file=2,line=99,span=0\n'),
  '840 ../../core/main.c:7\n848 ../../core/main.c:9\n84C -\n854 ../../core/main.c:9\n855 -\n');
  assert.strictEqual(go('sdcc', 'L:C$main.c$6$0_0$15:4022\nL:C$main.c$11$1_0$15:402F\nL:C$other.c$1$0_0$1:5000\n', '../../core/main.c'), '4022 ../../core/main.c:6\n402F ../../core/main.c:11\n');
  assert.strictEqual(go('z88dk', '_found = $821C ; addr, public, , m, code_compiler, ../../core/main.c:23\n'
    + '__C_LINE_24__2e_2e = $8226 ; addr, local, , m, code_compiler, ../../core/main.c::found::1::4:24\n__C_LINE_0__2e = $80D0 ; addr, local, , m, , ../../core/main.c:0\n'), '8226 ../../core/main.c:24\n');
  assert.match(fs.readFileSync(path.join(d, 'in'), 'utf8'), /^_found[^\n]*\n$/, 'the line labels are out of the map');
  assert.strictEqual(go('sdcc', 'nothing', 'main.c'), null);
  fs.rmSync(d, { recursive: true });
});
