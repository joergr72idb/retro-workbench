'use strict';
// The answers are the kits' own (their MCP servers, recorded 2026-12-28).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../../src/debugtext');
const S = require('../../src/symbols');
const I = require('../../src/inspector');

const REGS = {
  c64: ['{\n "pc": "$0B0F",\n "A": "00",\n "X": "00",\n "SP": "EF",\n "P": "------Z-"\n}', 0x0B0F],
  apple2: ['PC=23A9 SP=01F9 A=00 X=27 Y=00 P=36  65C02\nflags ---B-IZ-  line 93  frame 520  cycles 8861645', 0x23A9],
  cpc: ['{"regs":{"pc":189,"sp":49122,"af":12077,"a":47,"im":1,"flags":"--5-3P-C"}}', 189],
  zx: ['{\n "pc": "0038",\n "sp": "7F9F",\n "af": "0054"\n}', 0x38],
  st: ['{\n "D0": "00002304",\n "SR": "2300",\n "PC": "00FC0604",\n "text": "SR=2300"\n}', 0xFC0604],
  amiga: ['d0 00000000  d1 00AF0000\npc FE530C  sr 2000  usp 00AFFD4C  isp 0007F000\nnext: FE530C  bra.s $FE52E4\n(the registers between two frames - pause first for a still picture)', 0xFE530C],
  ql: ['d0=0002BA00  d1=00000000\nusp=000DFFEC  ssp=00028468  sr=2000\npc=000C40  1828 0012            move.b $12(a0),d4', 0xC40],
  pc: ['{\n "eax": 1,\n "ecx": 33932,\n "linear_pc": "0xF3A3D"\n}', 0xF3A3D],
};

test('the program counter from every kit\'s registers', () => {
  for (const [m, [text, pc]] of Object.entries(REGS)) assert.strictEqual(D.pcOf(text), pc, m);
  assert.strictEqual(D.pcOf('no emulator'), null);
});

test('registers for reading: JSON as name=value in hex, the others as they are', () => {
  assert.strictEqual(D.registers(REGS.cpc[0]), 'pc=00BD  sp=BFE2  af=2F2D  a=2F  im=01  flags=--5-3P-C');
  assert.match(D.registers(REGS.pc[0]), /^eax=00000001  ecx=0000848C/);
  assert.match(D.registers(REGS.c64[0]), /^pc=0B0F  A=00/);
  assert.ok(!D.registers(REGS.amiga[0]).includes('between two frames'));
});

test('disassembly: every kit\'s lines, notes left out, breakpoint and PC marks', () => {
  const a = (t) => D.disassembly(t).map((r) => r.addr);
  assert.deepStrictEqual(a('.C:0b0f  F0 FC       BEQ $0B0D\n.C:0b11  A2 00       LDX #$00'), [0x0B0F, 0x0B11]);
  assert.deepStrictEqual(a('>*2044  20 7C 26     JSR $267C\n  2047  B2 80        LDA ($80)'), [0x2044, 0x2047]);
  assert.deepStrictEqual(a('F30B: F0 65     BEQ $F372'), [0xF30B]);
  assert.deepStrictEqual(a('>FE530C  bra.s $FE52E4\n FE530E  movea.l $22(a3),a0'), [0xFE530C, 0xFE530E]);
  assert.deepStrictEqual(a("- 'pc' -> $fcd03e\n(PC)\n00fcd03e 4e72 2300                stop #$2300"), [0xFCD03E]);
  assert.deepStrictEqual(D.disassembly('{"lines":[{"addr":191,"bytes":"2ab9b8","text":"LD   HL,(&B8B9)"}]}'), [{ addr: 191, text: '2A B9 B8     LD   HL,(&B8B9)' }]);
});

test('bytes of a hex dump: only the bytes, never the characters beside them', () => {
  assert.deepStrictEqual(D.bytes('4000  41 42 20 43 44                                   AB CD', 5), [0x41, 0x42, 0x20, 0x43, 0x44]);
  assert.deepStrictEqual(D.bytes('00004000: 0a ff                                             ..', 2), [10, 255]);
  assert.deepStrictEqual(D.bytes('{"addr":16384,"data":"0102"}\n4000  01 02                                            ..', 2), [1, 2]);
  assert.strictEqual(D.bytes('4000  01', 2), null);
  assert.strictEqual(D.bytes("error: unknown name 'main'", 2), null);
  assert.deepStrictEqual(D.value([0x34, 0x12], false), { hex: '$1234', dec: '4660' });
  assert.deepStrictEqual(D.value([0x12, 0x34], true), { hex: '$1234', dec: '4660' });
  assert.deepStrictEqual(D.value([65], false), { hex: '$41', dec: "65  'A'" });
  assert.deepStrictEqual(D.value([255, 255, 255, 255], false), { hex: '$FFFFFFFF', dec: '4294967295' });
  assert.strictEqual(D.value([72, 73, 0, 72, 73, 0, 1, 2], false).dec, 'HI.HI...');
});

test('stopped or still running', () => {
  assert.ok(D.isStopped('{\n "state": "stopped",\n "pc": "$2044"\n}') && D.isStopped('{"stopped": true, "pc": "8138"}') && D.isStopped('{"pc":16418,"reason":"breakpoint"}'));
  assert.ok(!D.isStopped('{"state": "running"}') && !D.isStopped('{"stopped": false, "note": "timed out; still running"}') && !D.isStopped('running'));
});

const LBL = 'al 000840 ._tick\nal 000859 ._main\nal 000E43 ._score\nal 000D7E .pusha\nal 0008A0 .L0012\nal 000900 .@L0\nal 000EA6 .__BSS_SIZE__\n';
const MAPS = {
  cc65: 'Modules list:\nExports list by name:\n---------------------\nBSOUT                     00FFD2 RLA    CURS_X                    0000D3 RLZ    \n_main                     000840 RLA    __BSS_SIZE__              000001 REA    \n\nExports list by value:\n----\n_other   000001 RLA\n',
  sdcc: 'ASxxxx Linker V03.00\nArea   Addr\n_CODE  00004000 ...\n     00004022  _main                              main\n     0000410F  _rp_print                          platform\n',
  z88dk: '_main                           = $8138 ; addr, public, , X_c, code_compiler, ../../core/main.c::main::0::1:11\ni_2                             = $81E1 ; addr, local, , platform_c, code_compiler, x\nSIZE                            = $0010 ; const, public, , x, ,\n',
};

test('names from label files and maps, without the compilers\' own labels', () => {
  assert.deepStrictEqual([...S.parse(LBL).keys()], ['_tick', '_main', '_score', 'pusha']);
  assert.deepStrictEqual([...S.parse(MAPS.cc65)], [['BSOUT', 0xFFD2], ['CURS_X', 0xD3], ['_main', 0x840]]);
  assert.deepStrictEqual([...S.parse(MAPS.sdcc)], [['_main', 0x4022], ['_rp_print', 0x410F]]);
  assert.deepStrictEqual([...S.parse(MAPS.z88dk)], [['_main', 0x8138]]);
  assert.strictEqual(S.parse('no map at all\n'), null);
});

test('typed addresses: names of the program, name + offset, everything else as typed', () => {
  const n = S.parse(LBL);
  assert.strictEqual(S.resolve(n, 'score').text, '$0E43');
  assert.strictEqual(S.resolve(n, ' score + 1 ').text, '$0E44');
  assert.strictEqual(S.resolve(n, 'tick+$10').text, '$0850');
  assert.strictEqual(S.resolve(n, 'pusha').text, '$0D7E');
  for (const t of ['$0400', '1024', 'nothing', 'BEEF', '1234:0010']) assert.deepStrictEqual(S.resolve(n, t), { text: t });
  assert.deepStrictEqual(S.resolve(null, 'main'), { text: 'main' });
});

test('an address\'s function, and the listing around the program counter with names', () => {
  const n = S.parse(LBL);
  assert.deepStrictEqual(S.nearest(n, 0x845), { name: '_tick', plain: 'tick', offset: 5, c: true });
  assert.strictEqual(S.nearest(n, 0xF30B), null);
  assert.strictEqual(S.nearest(n, 0x100), null);
  assert.strictEqual(D.named('6D 43 0E    ADC $0E43', n), '6D 43 0E    ADC $0E43   ; score');
  assert.strictEqual(D.named('LD DE,(0E43)', n), 'LD DE,(0E43)   ; score');
  assert.strictEqual(D.named('CALL 0D7E', n), 'CALL 0D7E   ; pusha');
  assert.strictEqual(D.named('8D 43 0E  STA $0E43 ;_score', n), '8D 43 0E  STA $0E43 ;_score');
  const rows = [0x840, 0x843, 0x845, 0x847, 0x848, 0x84B, 0x84E, 0x850, 0x853].map((addr) => ({ addr, text: 'NOP' }));
  const l = D.listing(rows, 0x850, n);
  assert.strictEqual(l[0].addr, 0x843);
  assert.deepStrictEqual(l.filter((r) => r.pc).map((r) => r.addr), [0x850]);
  assert.strictEqual(D.listing(rows, 0x840, n)[0].label, 'tick');
  assert.strictEqual(D.listing(rows, null, n).length, 9);
});

test('a function in the source: the definition, not its prototype or a call', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-src-'));
  try {
    fs.mkdirSync(path.join(d, 'build'));
    fs.writeFileSync(path.join(d, 'build', 'main.c'), 'void tick(void) {}\n');
    fs.writeFileSync(path.join(d, 'main.c'), 'void tick(unsigned char step);\nstatic int one(void) { return 1; }\n\nvoid tick(unsigned char step)\n{\n    tick(1);\n}\n');
    fs.writeFileSync(path.join(d, 'a.s'), '; asm\n_fast: rts\n');
    assert.deepStrictEqual(S.findFunction([d], 'tick'), { file: path.join(d, 'main.c'), line: 3 });
    assert.strictEqual(S.findFunction([d], 'one').line, 1);
    assert.deepStrictEqual(S.findFunction([d], 'fast'), { file: path.join(d, 'a.s'), line: 1 });
    assert.strictEqual(S.findFunction([d], 'none'), null);
    fs.writeFileSync(path.join(d, 'g.map'), 'x'); fs.writeFileSync(path.join(d, 'build', 'g.lbl'), LBL);
    assert.strictEqual(S.locate(path.join(d, 'g.prg'), path.join(d, 'g.map')), path.join(d, 'build', 'g.lbl'));
    fs.utimesSync(path.join(d, 'build', 'g.lbl'), 1000, 1000);
    assert.strictEqual(S.locate(path.join(d, 'g.prg'), path.join(d, 'g.map')), path.join(d, 'g.map'), 'labels of an older build');
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test('tools under other names: the CPC\'s and the Amiga\'s buttons work, over and out as each kit has them', () => {
  const t = (name, properties) => ({ name, inputSchema: { properties: properties || {} } });
  const cpc = I.capabilities([t('get_registers'), t('resume'), t('step'), t('step_over'), t('step_out')]);
  assert.deepStrictEqual([cpc.registers, cpc.continue, cpc.over, cpc.out], ['get_registers', 'resume', { name: 'step_over', args: {} }, { name: 'step_out', args: {} }]);
  const c64 = I.capabilities([t('registers'), t('continue'), t('step', { mode: { enum: ['into', 'over', 'out'] } })]);
  assert.deepStrictEqual([c64.registers, c64.continue, c64.out], ['registers', 'continue', { name: 'step', args: { mode: 'out' } }]);
  const st = I.capabilities([t('step', { over: { type: 'boolean' } })]);
  assert.deepStrictEqual([st.over, st.out], [{ name: 'step', args: { over: true } }, null]);
  assert.strictEqual(I.keyName({ description: 'Press one key: Space, Enter, Escape, KeyA, Digit1, F1' }, 'esc'), 'Escape');
});

test('registers that can be set: from the tool\'s list with single flags, or from the answer itself', () => {
  const xl = { name: 'set_register', inputSchema: { properties: { name: { enum: ['PC', 'A', 'X', 'Y', 'S', 'N', 'V', 'D', 'I', 'Z', 'C'] } } } };
  const at = '{\n "pc": "$2F90",\n "A": "0A",\n "X": "00",\n "Y": "01",\n "S": "F2",\n "P": "--*---ZC",\n "instruction": "68        PLA"\n}';
  assert.strictEqual(D.settable(at, xl).map((r) => `${r.name}=${r.value}`).join(' '), 'PC=$2F90 A=$0A X=$00 Y=$01 S=$F2 N=0 V=0 D=0 I=0 Z=1 C=1');
  const any = { name: 'set_register', inputSchema: { properties: { name: { type: 'string' } } } };
  assert.strictEqual(D.settable(REGS.apple2[0], any).map((r) => `${r.name}=${r.value}`).join(' '), 'pc=$23A9 sp=$01F9 a=$00 x=$27 y=$00 p=$36');
  assert.strictEqual(D.settable('d0=00000000  d1=0000005A\nusp=000DFFEC  ssp=00028468  sr=2014 -SX-Z-- (int mask 0)\npc=01C030  AAA9', any).map((r) => r.name).join(' '), 'd0 d1 usp ssp sr pc');
  assert.deepStrictEqual(D.settable(at, null), []);
});

test('the watched place in a stop, and who wrote a chip register', () => {
  assert.strictEqual(D.watchOf('{"state": "stopped", "watch": "COLOR00 ($DFF180) is written: $0000 (by the copper at $00FAAC)", "pc": "$FA9052"}'),
    'COLOR00 ($DFF180) is written: $0000 (by the copper at $00FAAC)');
  assert.strictEqual(D.watchOf('{"state": "stopped", "pc": "$FA9052"}'), '');
  assert.strictEqual(D.watchOf('stopped'), '');
  const names = new Map([['_set_chips', 0xC3F400], ['_main', 0xC3F480]]);
  let w = D.writer({ who: 'cpu', address: '$C3F412', line: 193, count: 2 }, names);
  assert.strictEqual(w.text, 'set_chips, line 193');
  assert.strictEqual(w.title, 'written 2 times, last by the instruction at $C3F412 (set_chips + 18), while the picture was at line 193');
  w = D.writer({ who: 'copper', address: '$00FAAC', line: 39, count: 1 }, names);
  assert.strictEqual(w.text, 'copper, line 39');
  assert.match(w.title, /^written once, last by the copper list at \$00FAAC,/);
  assert.strictEqual(D.writer({ who: 'cpu', address: '$FDD908', line: 1, count: 1 }, names).text, '$FDD908, line 1', 'the ROM');
  assert.strictEqual(D.writer({ who: 'cpu', address: '$FDD908', line: 1, count: 1 }, null).text, '$FDD908, line 1');
});

test('settable: the 68000\'s flags are bits of sr', () => {
  const tool = { inputSchema: { properties: { name: { enum: ['d0', 'a7', 'pc', 'sr', 'X', 'N', 'Z', 'V', 'C'] } } } };
  const text = 'd0=00000000  d1=00AF0000\na0=00C00000  a7=00AFFD4C\npc=FE530C  sr=2011 X---C  usp=00AFFD4C  isp=0007F000\nnext: FE530C  bra.s $FE52E4';
  assert.deepStrictEqual(D.settable(text, tool).map((x) => `${x.name}=${x.value}`),
    ['d0=$00000000', 'a7=$00AFFD4C', 'pc=$FE530C', 'sr=$2011', 'X=1', 'N=0', 'Z=0', 'V=0', 'C=1']);
  assert.strictEqual(D.pcOf(text), 0xFE530C);
});

test('settable: the PC, numbers of 32 bits and the linear address', () => {
  const tool = { inputSchema: { properties: { name: { enum: ['pc', 'ax', 'ip', 'flags', 'cs', 'C', 'Z', 'I'] } } } };
  const text = '{"eax": 4660, "eip": 11091, "eflags": 582, "cs": 61440, "linear_pc": "0xf2b53"}';
  assert.deepStrictEqual(D.settable(text, tool).map((x) => `${x.name}=${x.value}`), ['pc=$F2B53', 'ax=$1234', 'ip=$2B53', 'flags=$0246', 'cs=$F000', 'C=0', 'Z=1', 'I=1']);
});
