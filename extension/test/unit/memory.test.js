'use strict';
// Map excerpts are real (Quest of the Four clients, 2026-12-22): ld65, sdldz80, z88dk, wlink.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../../src/memory');

const CC65 = `Segment list:
-------------
Name                   Start     End    Size  Align
----------------------------------------------------
AUTOSTRT              000000  000005  000006  00001
EXEHDR                000000  000001  000002  00001
ZEROPAGE              000082  00009B  00001A  00001
STARTUP               002000  002062  000063  00001
CODE                  00206F  0049A1  002933  00001
SYSCHK                002E00  002EF5  0000F6  00001
RODATA                0049A2  004CF8  000357  00001
DATA                  004CF9  004D2C  000034  00001
BSS                   004D2D  006D8D  002061  00001
EMPTY                 00F000  00F000  000000  00001


Exports list by name:
__LOWCODE_SIZE__          000000 REA    __MAIN_START__            002000 RLA
__RESERVED_MEMORY__       000000 REA    __STACKSIZE__             000800 REA
`;
const SDCC = `Area                                    Addr        Size        Decimal Bytes (Attributes)
     00000402  l__STACK
     0000244E  l__DATA
     000035CE  l__CODE
     00004010  s__CODE
     0000767D  s__DATA
     00009ACC  s__BSS
     00009ACC  s__STACK
`;
const Z88DK = `CRT_ORG_CODE                    = $8000 ; const, local, , zx82_crt0, , spec_crt0.asm:57
__BANK_0_END_tail               = $C000 ; const, public, def, , BANK_0,
__BSS_END_tail                  = $DF7E ; const, public, def, , ,
__CODE_END_tail                 = $BAFF ; const, public, def, , ,
`;
const WATCOM = `Group                           Address              Size
=====                           =======              ====
DGROUP                          02c5:0000            000021f0
Segment                Class          Group          Address         Size
=======                =====          =====          =======         ====
BEGTEXT                CODE           AUTO           0000:0000       00000007
_TEXT                  CODE           AUTO           0000:0008       00002c43
_DATA                  DATA           DGROUP         02e6:000c       00000084
_BSS                   BSS            DGROUP         02f0:0002       00001737
STACK                  STACK          DGROUP         0464:0000       00000800
`;

test('cc65 map: highest segment end + C stack, empty segments left out', () => {
  assert.deepStrictEqual(M.cc65Map(CC65), { end: 0x6D8E + 0x800, stack: 0x800 });
  assert.throws(() => M.cc65Map('nothing'), /no segment list/);
});

test('SDCC map: s__STACK + l__STACK', () => {
  assert.deepStrictEqual(M.sdccMap(SDCC), { end: 0x9ACC + 0x402, stack: 0x402 });
  // without a stack area: the highest area end
  assert.deepStrictEqual(M.sdccMap('     00000100  l__DATA\n     00008000  s__DATA\n     00000010  l__CODE\n     00004000  s__CODE\n'), { end: 0x8100, stack: 0 });
});

test('z88dk map: __BSS_END_tail', () => {
  assert.deepStrictEqual(M.z88dkMap(Z88DK), { end: 0xDF7E, stack: 0 });
  assert.throws(() => M.z88dkMap('x = $1'), /no __BSS_END_tail/);
});

test('Watcom map: CODE class segments and DGROUP', () => {
  assert.deepStrictEqual(M.watcomMap(WATCOM), { sizes: { code: 7 + 0x2c43, data: 0x21f0 } });
});

test('TOS header: text + data + BSS', () => {
  const b = Buffer.alloc(40);
  b.writeUInt16BE(0x601a, 0); b.writeUInt32BE(1000, 2); b.writeUInt32BE(200, 6); b.writeUInt32BE(30, 10);
  assert.deepStrictEqual(M.tosHeader(b), { total: 1230, parts: { text: 1000, data: 200, bss: 30 } });
  assert.throws(() => M.tosHeader(Buffer.alloc(40)), /\$601A/);
});

test('hunk header: all hunks in longwords, memory flags masked, extra memory type long skipped', () => {
  const longs = [0x3f3, 0, 3, 0, 2, 100, 0x40000000 | 50, 0xC0000000 | 10, 0x1234];  // chip flag, own type
  const b = Buffer.alloc(longs.length * 4 + 8);
  longs.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4));
  assert.deepStrictEqual(M.hunkHeader(b), { total: (100 + 50 + 10) * 4, parts: { hunks: 3 } });
  assert.throws(() => M.hunkHeader(Buffer.alloc(32)), /\$3F3/);
});

test('QDOS XTcc trailer: code + dataspace', () => {
  const b = Buffer.concat([Buffer.alloc(1000), Buffer.from('XTcc'), Buffer.from([0, 0, 0x1c, 0x2e])]);
  assert.deepStrictEqual(M.qdosXtcc(b), { total: 1000 + 0x1c2e, parts: { code: 1000, dataspace: 0x1c2e } });
  assert.throws(() => M.qdosXtcc(Buffer.alloc(100)), /XTcc/);
});

function dir(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-mem-'));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}

test('the map: named in the project, beside the program, else the only one below the folder', () => {
  const cc = { read: 'cc65-map', areas: [] };
  let r = dir({ 'quest.xex': '', 'build/quest.map': CC65 });
  assert.strictEqual(M.locate(cc, { program: path.join(r, 'quest.xex'), dir: r }).file, path.join(r, 'build/quest.map'));
  r = dir({ 'quest.xex': '', 'quest.map': CC65, 'build/other.map': CC65 });
  assert.strictEqual(M.locate(cc, { program: path.join(r, 'quest.xex'), dir: r }).file, path.join(r, 'quest.map'));
  r = dir({ 'quest.xex': '', 'build/a.map': '', 'build/b.map': '' });
  assert.match(M.locate(cc, { program: path.join(r, 'quest.xex'), dir: r }).missing, /2 maps .* name one/);
  assert.strictEqual(M.locate(cc, { program: path.join(r, 'quest.xex'), dir: r, map: path.join(r, 'build/b.map') }).file, path.join(r, 'build/b.map'));
  r = dir({ 'quest.xex': '' });
  assert.match(M.locate(cc, { program: path.join(r, 'quest.xex'), dir: r }).missing, /no linker map/);
  // header readers read the program itself
  assert.strictEqual(M.locate({ read: 'tos-header' }, { program: path.join(r, 'quest.xex'), dir: r }).file, path.join(r, 'quest.xex'));
  assert.match(M.locate({ read: 'tos-header' }, { program: path.join(r, 'nope.tos'), dir: r }).missing, /not built yet/);
});

test('check: ok, warning above 90 %, error above 100 %; address ranges and sizes', () => {
  const r = dir({ 'a.map': CC65, 'w.map': WATCOM });
  const end = 0x6D8E + 0x800;                          // $758E
  const at = (limit) => M.check({ read: 'cc65-map', areas: [{ name: 'RAM', start: '0x2000', end: limit, note: 'n' }] }, path.join(r, 'a.map'))[0];
  const ok = at('0xBC20');
  assert.strictEqual(ok.level, 'ok');
  assert.strictEqual(ok.used, end - 0x2000);
  assert.match(ok.text, /^RAM: ends at \$758E \(with 2\.0 KB stack\), limit \$BC20: 21\.4 KB of 39\.0 KB \(55 %\)$/);
  assert.strictEqual(at('$' + (0x2000 + Math.ceil((end - 0x2000) / 0.95)).toString(16)).level, 'warning');
  assert.strictEqual(at('0x7000').level, 'error');
  const pc = M.check({ read: 'watcom-map', areas: [{ name: 'code', size: 65536 }, { name: 'data', size: 9000 }] }, path.join(r, 'w.map'));
  assert.deepStrictEqual(pc.map((x) => [x.area, x.used, x.level]), [['code', 11338, 'ok'], ['data', 8688, 'warning']]);
});

test('validate: unknown reader, empty areas, bad ranges', () => {
  assert.deepStrictEqual(M.validate(undefined), []);
  assert.deepStrictEqual(M.validate({ read: 'cc65-map', areas: [{ name: 'RAM', start: '0x2000', end: '0xBC20' }] }), []);
  assert.strictEqual(M.validate({ read: 'nope', areas: [] }).length, 2);
  assert.strictEqual(M.validate({ read: 'cc65-map', areas: [{ name: 'RAM', start: '0x9000', end: '0x8000' }, { name: 'x' }] }).length, 2);
  assert.strictEqual(M.num('&A5F7'), 0xA5F7);
  assert.strictEqual(M.num('$FF58'), 0xFF58);
  assert.strictEqual(M.num('65536'), 65536);
});

test('overview: a row per area, too big, not checked, failed; the text table and the panel', () => {
  const { overview, overviewText } = require('../../src/memory');
  const { html } = require('../../src/panel');
  const area = (used, avail, level) => ({ area: 'RAM', used, avail, ratio: used / avail, level, text: 't', note: '' });
  const rows = overview([
    { machine: 'amiga', name: 'Amiga', ok: true, size: 20480, warnings: 2, errors: 0, memory: { results: [area(20480, 524288, 'ok')] } },
    { machine: 'c64', name: 'C64 <b>', ok: false, size: 51200, warnings: 0, errors: 0, memory: { results: [area(51200, 40960, 'error')] } },
    { machine: 'cpc', name: 'CPC', ok: true, size: 1024, memory: { missing: 'no linker map' } },
    { machine: 'ql', name: 'QL', ok: false, errors: 3, warnings: 1 },
  ]);
  assert.deepStrictEqual(rows.map((r) => r.level), ['ok', 'error', 'none', 'error']);
  assert.strictEqual(rows[0].free, '492.0 KB');
  assert.strictEqual(rows[0].warnings, '2');
  assert.strictEqual(rows[1].free, '10.0 KB too much');
  assert.strictEqual(rows[3].warnings, '3 errors, 1 warnings');
  const text = overviewText(rows);
  assert.strictEqual(text.length, 5);
  assert.match(text[2], /125 %.*does not fit$/);
  assert.match(text[3], /not checked: no linker map/);
  assert.match(text[4], /build failed$/);
  const h = html([], { overview: rows });
  assert.match(h, /<tr class="error"[^>]*><td>C64 &lt;b&gt;<\/td>/);
  assert.doesNotMatch(html([]), /<table/);
});

// GNU ld for the TI-99/4A, 2027-01-01: Quest of the Four (disk) and the kit's hello (cartridge), the lines that count
const LD = (text, size, data, bss) => `Linker script and memory map\n\n.text           0x0000${text}     0x${size}\n .text          0x0000${text}      0x17a x.o\n.data.rel.ro\n.data           0x00002080       0x${data}\n.data1\n.bss            0x0000${(0x2080 + parseInt(data, 16)).toString(16)}     0x${bss}\n`;
test("GNU ld's map: each place of a program has its own limit", () => {
  const mem = { read: 'ld-map', areas: [{ name: 'cartridge', at: '0x6000', sections: ['.text', '.data'], size: 8192 }, { name: 'program', at: '0xA000', sections: ['.text', '.data'], size: 24576 }, { name: 'data', sections: ['.data', '.bss'], size: 7040 }] };
  assert.deepStrictEqual(M.validate(mem), []);
  assert.match(M.validate({ read: 'ld-map', areas: [{ name: 'x', size: 5 }] })[0], /sections/);
  const r = dir({ 'quest1.map': LD('a000', '2eb8', '8', '19fc'), 'hello.map': LD('6000', '11d0', '14', '124'), 'big.map': LD('6000', '2100', '14', '1f00'), 'else.map': LD('7000', '10', '0', '0') });
  const use = (f) => M.check(mem, path.join(r, f)).map((x) => [x.area, x.used, x.level]);
  assert.deepStrictEqual(use('quest1.map'), [['program', 11968, 'ok'], ['data', 6660, 'warning']]);
  assert.deepStrictEqual(use('hello.map'), [['cartridge', 4580, 'ok'], ['data', 312, 'ok']]);
  assert.deepStrictEqual(use('big.map'), [['cartridge', 8468, 'error'], ['data', 7956, 'error']]);
  assert.throws(() => use('else.map'), /begins at \$7000/);
});
