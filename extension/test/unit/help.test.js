'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('../../src/cpu6502');
const h = require('../../src/machinehelp');
const { cc65Segments, segments } = require('../../src/memory');
const z = require('../../src/cpuz80');
const m68 = require('../../src/cpu68000');
const relocate = require('../../src/relocate');
const cpuhelp = require('../../src/cpuhelp');

test('6502: the number of instructions, sizes, cycles from the books', () => {
  assert.strictEqual(c.table('6502').size, 151);
  assert.strictEqual(c.table('6510'), c.table('6502'));
  assert.strictEqual(c.table('65C02').size, 178);
  assert.strictEqual(c.list('6502').length, 56);
  assert.strictEqual(c.list('65C02').filter((x) => x.isNew).length, 8);       // BRA PHX PHY PLX PLY STZ TRB TSB; INA and DEA are INC A and DEC A here
  const d = (cpu, ...b) => c.describe(cpu, b);
  assert.deepStrictEqual([d('6502', 0xBD, 0x00, 0xD4).form, d('6502', 0xBD, 0x00, 0xD4).cycles, d('6502', 0xBD, 0x00, 0xD4).address], ['abs,X', '4 cycles, 1 more across a page', 0xD400]);
  assert.strictEqual(d('6502', 0x9D, 0, 4).cycles, '5 cycles');
  assert.match(d('6502', 0xD0, 0xFE).cycles, /^2 cycles, 3 when it branches/);
  assert.strictEqual(d('6502', 0x6C, 0, 3).cycles, '5 cycles');
  assert.strictEqual(d('65C02', 0x6C, 0, 3).cycles, '6 cycles');
  assert.match(d('65C02', 0x1E, 0, 3).cycles, /^6 cycles, 1 more/);
  assert.strictEqual(d('65C02', 0x89, 1).flags, 'Z');
  assert.ok(d('6502', 0x8D, 0, 0xA0).writes && !d('6502', 0xAD, 0, 0xA0).writes && !d('6502', 0x0A).writes);
  assert.match(c.list('65C02').find((x) => x.name === 'INC').forms.find((f) => f.form === 'abs,X').note, /6 in Apple's manual/);
  assert.strictEqual(d('6502', 0x02).name, null);
  assert.match(d('65C02', 0x02).does, /does nothing/);
  assert.strictEqual(d('Z80', 0), null);
  assert.ok(!c.knows('toString') && !c.knows(undefined));
});

// the machines with a 68000 have holes between memory and chips: every line in order, inside the addresses there are
const WIDE = { 'atari-st': 0x1000000, amiga: 0x1000000, ql: 0x100000 };
test('memory maps: no hole, no overlap, every line has its book', () => {
  for (const [m, x] of Object.entries(h.MACHINES)) {
    let next = 0;
    for (const [from, to, name, , s] of x.areas) { assert.ok(WIDE[m] ? from >= next && to < WIDE[m] : from === next, `${m} ${name}`); assert.ok(to >= from); next = to + 1; assert.ok(h.BOOKS[s.book] && (s.pdf || !h.BOOKS[s.book].find || s.book === 'blitter'), `${m} ${name}`); }
    for (const [ports, name, , s] of x.ports || []) assert.ok(ports && name && h.BOOKS[s.book]);
    if (!WIDE[m]) assert.strictEqual(next, 0x10000, m);
    if (m === 'ql') assert.strictEqual(next, WIDE.ql);
    assert.ok(x.overview.every(([, , s]) => h.BOOKS[s.book] && (s.pdf || !h.BOOKS[s.book].find)), m);
  }
  assert.strictEqual(h.where('c64', 0xD418).name, 'SID');
  assert.strictEqual(h.where('atari-xl', 0xD01F).name, 'GTIA');
  assert.strictEqual(h.where('pc', 0), null);
});

test('help: the program and the program counter in the map, books by their PDFs', () => {
  const map = 'Segment list:\n-------------\nName                   Start     End    Size  Align\n' +
    'ZEROPAGE               000002  00001B  00001A  00001\nLOADADDR 0007FF 000800 000002 00001\nCODE                   000840  001FFF  0017C0  00001\nBSS   002000  00200F  000010  00001\nNONE   002010  002010  000000  00001\n\n\nExports list by name:\nCODE 000001 000002 000003\n';
  const seg = cc65Segments(map);
  assert.deepStrictEqual(seg.map((s) => s.name), ['ZEROPAGE', 'CODE', 'BSS']);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-lib-'));
  fs.mkdirSync(path.join(d, 'c64'));
  fs.writeFileSync(path.join(d, 'c64', "Commodore 64 Programmer's Reference Guide - Commodore.pdf"), '');
  const files = h.library(d), p = h.help('c64', { segments: seg, pc: 0xE5CD, files });
  assert.deepStrictEqual(Object.keys(files), ['c64']);
  assert.deepStrictEqual(p.map.filter((r) => r.yours).map((r) => r.yours), ['$0002-$001B', '$0840-$200F']);
  assert.deepStrictEqual(p.map.filter((r) => r.pc).map((r) => r.name), ['KERNAL']);
  assert.strictEqual(p.map[0].source.book, 'c64');
  assert.strictEqual(h.help('c64').map[0].source.book, null);
  assert.deepStrictEqual(h.library(path.join(d, 'none')), {});
  assert.strictEqual(h.help('pc'), null);
});

test('Z80: every opcode has a size and a time, 628 are in the manual', () => {
  const l = z.list('Z80', 'cpc');
  assert.deepStrictEqual([l.length, l.reduce((n, x) => n + x.forms.reduce((k, f) => k + f.all.split(', ').length, 0), 0)], [67, 628]);
  assert.ok(l.every((x) => x.does && z.SET[x.name]));
  for (const pre of [[], [0xCB], [0xED], [0xDD], [0xFD], [0xDD, 0xCB, 5], [0xFD, 0xCB, 5]])
    for (let i = 0; i < 256; i++) {
      const r = z.decode([...pre, i, 0x12, 0x34, 0x56].slice(0, 4));
      assert.ok(r && r.does && r.size >= 1 && r.size <= 4 && r.t.length === r.us.length, `${pre} ${i}`);
      r.t.forEach((t, k) => assert.ok(r.us[k] * 4 >= t && r.us[k] * 4 - t < 12, `${r.name} ${r.form}`));
    }
  const d = (m, ...b) => z.describe('Z80', b, m);
  assert.strictEqual(d('zx-spectrum', 0x7E).cycles, '7 T states');
  assert.strictEqual(d('cpc', 0x7E).cycles, '2 µs (7 T states)');
  assert.strictEqual(d('cpc', 0x20, 0xFE).cycles, '3 µs (12 T states) when it jumps, else 2 µs (7 T states)');
  assert.strictEqual(d('zx-spectrum', 0xED, 0xB0).cycles, '21 T states each time round, 16 T states the last time');
  assert.deepStrictEqual([d('cpc', 0xDD, 0x36, 0xFB, 0x12).form, d('cpc', 0xDD, 0x36, 0xFB, 0x12).does], ['(IX-$05),$12', 'stores $12 at IX-$05']);
  assert.strictEqual(d('cpc', 0xDD, 0x66, 1).form, 'H,(IX+$01)');
  assert.strictEqual(d('cpc', 0xDD, 0x65).form, 'IXH,IXL');
  assert.match(d('cpc', 0xDD, 0x65).note, /not in Zilog's manual/);
  assert.deepStrictEqual([d('cpc', 0x32, 0, 0xC0).address, d('cpc', 0x32, 0, 0xC0).writes], [0xC000, true]);
  assert.match(d('cpc', 0xAF).does, /^A = 0$/);
  assert.match(d('cpc', 0xED, 0x49).note, /B selects the chip/);
  assert.strictEqual(d('zx-spectrum', 0xED, 0x49).note, '');
  assert.strictEqual(d('cpc', 0xCD, 0x12), null);
  assert.strictEqual(z.decode([0x18, 0xFE]).jump, 0);
});

test('Z80 machines: ports, restarts, the program from the maps of SDCC and z88dk', () => {
  assert.match(h.port('zx-spectrum', 0xFE), /^port \$FE: ULA/);
  assert.match(h.port('zx-spectrum', 0x1F), /Joystick/);
  assert.strictEqual(h.port('zx-spectrum', 0x7F), '');
  assert.strictEqual(h.port('cpc', 0xFE), '');
  assert.match(h.restart('cpc', 0x28), /^FIRM JUMP/);
  assert.match(h.restart('zx-spectrum', 0x10), /prints/);
  assert.strictEqual(h.restart('c64', 0x10), '');
  for (const m of ['cpc', 'zx-spectrum']) { const p = h.help(m); assert.strictEqual(p.restarts.length, 8); assert.ok(p.ports.every((x) => x.name && x.source.text)); }
  const sdcc = '     00000003  l__HEADER0\n     00000000  l__BSS\n     00000402  l__STACK\n     00001306  l__CODE\n     00004010  s__CODE\n     00005D50  s__BSS\n     00005D50  s__STACK\n';
  assert.deepStrictEqual(segments({ read: 'sdcc-map', areas: [{ start: '0x4000' }] }, sdcc).map((s) => [s.name, s.start, s.end]), [['start', 0x4000, 0x400F], ['CODE', 0x4010, 0x5315], ['STACK', 0x5D50, 0x6151]]);
  assert.deepStrictEqual(segments({ read: 'z88dk-map' }, 'CRT_ORG_CODE                    = $8000 ; const\n__BSS_END_tail                  = $8FCC ; const\n'), [{ name: 'program', start: 0x8000, end: 0x8FCB }]);
  assert.deepStrictEqual(segments({ read: 'tos-header' }, ''), []);
});

test('the families of CPUs, and the bytes of a line', () => {
  assert.ok(cpuhelp.knows('Z80') && cpuhelp.knows('6510') && cpuhelp.knows('68000') && cpuhelp.knows('68008') && !cpuhelp.knows('8086') && !cpuhelp.knows(undefined));
  assert.match(cpuhelp.page('Z80', 'cpc').legend, /microseconds/);
  assert.match(cpuhelp.page('Z80', 'zx-spectrum').legend, /T states/);
  assert.strictEqual(cpuhelp.page('8086', 'pc'), null);
  assert.deepStrictEqual(cpuhelp.lineBytes('A9 00     LDA #$00'), [0xA9, 0]);
  assert.deepStrictEqual(cpuhelp.lineBytes('ADD A,B'), []);
  assert.deepStrictEqual(cpuhelp.lineBytes('DEC BC'), []);
});

const words = (s) => s.split(' ').flatMap((w) => [parseInt(w.slice(0, 2), 16), parseInt(w.slice(2), 16)]);
const d68 = (s, at = 0x1000, cpu = '68000', m = 'atari-st') => m68.describe(cpu, words(s), m, at);

test('68000: the instructions there are; everything else says so', () => {
  const l = m68.list('68000');
  assert.strictEqual(l.reduce((n, x) => n + x.forms.reduce((k, f) => k + f.n, 0), 0), 45816);     // as GNU objdump and sQLux count them
  assert.ok(l.every((x) => x.does && x.forms.length < 20 && x.forms.every((f) => f.cycles && f.form !== undefined)));
  assert.ok(['Bcc', 'BHI', 'DBcc', 'Scc', 'MOVEM'].filter((n) => l.some((x) => x.name === n)).length === 4);
  for (const s of ['4AFB', '1008', '0100', '4E71']) assert.ok(d68(`${s} 0000 0000`));
  assert.match(d68('4AFB 0000').does, /no instruction/);
  assert.match(d68('1008 0000').does, /no instruction/);                        // a byte of an address register
  assert.strictEqual(m68.decode([0x4E]), null);
  assert.strictEqual(m68.decode(words('33FC 0777')), null);                 // cut off
});

test("68000 and 68008: times from the tables of Motorola's manual", () => {
  const t = (s) => [d68(s).cycles, d68(s, 0x1000, '68008').cycles];
  const c = (a, b) => [`${a} clocks`, `${b} clocks`];
  assert.deepStrictEqual(t('3010'), c(8, 16));                              // MOVE.W (A0),D0
  assert.deepStrictEqual(t('23D0 0001 2345'), c(28, 56));                   // MOVE.L (A0),addr
  assert.deepStrictEqual(t('D081'), c(8, 12));                              // ADD.L D1,D0: 8, not 6, between registers
  assert.deepStrictEqual(t('0690 0000 0001'), c(28, 56));                   // ADDI.L #1,(A0): 20 + 8, 40 + 16
  assert.deepStrictEqual(t('4E75'), c(16, 32));
  assert.deepStrictEqual(t('4EB9 0001 0000'), c(20, 40));                   // JSR addr
  assert.deepStrictEqual(t('48E7 3F3E'), c(96, 192));                       // MOVEM.L 11 registers: 8 + 8n, 16 + 16n
  assert.deepStrictEqual(t('66FE'), ['10 clocks when it jumps, else 8', '18 clocks when it jumps, else 12']);
  assert.deepStrictEqual(t('51C8 FFFE'), ['10 clocks when it jumps, 14 when the count ends', '18 clocks when it jumps, 26 when the count ends']);
  assert.deepStrictEqual(t('E1A8'), ['8 clocks + 2 for each place', '12 clocks + 2 for each place']);
  assert.deepStrictEqual(t('80C1'), ['up to 140 clocks', 'up to 144 clocks']);
});

test('68000: what an instruction does, its flags and addresses', () => {
  const is = (s, form, does, flags) => { const x = d68(s); assert.deepStrictEqual([`${x.name} ${x.form}`.trim(), x.does, x.flags], [form, does, flags]); return x; };
  is('48E7 3F3E', 'MOVEM.L D2-D7/A2-A6,-(A7)', 'puts D2-D7/A2-A6 on the stack', '');
  is('4CDF 7CFC', 'MOVEM.L (A7)+,D2-D7/A2-A6', 'takes D2-D7/A2-A6 from the stack', '');
  is('2F00', 'MOVE.L D0,-(A7)', 'puts D0 on the stack', 'N Z, V = 0, C = 0');
  is('101F', 'MOVE.B (A7)+,D0', 'takes D0.B from the stack', 'N Z, V = 0, C = 0');
  is('12D8', 'MOVE.B (A0)+,(A1)+', 'copies the byte at A0 to the byte at A1; then A0 + 1; then A1 + 1', 'N Z, V = 0, C = 0');
  is('B081', 'CMP.L D1,D0', 'compares D0 with D1: only the flags change', 'N Z V C');
  is('E388', 'LSL.L #1,D0', 'shifts D0 left, 0 comes in, by 1', 'X N Z C, V = 0');
  is('70FF', 'MOVEQ #-1,D0', 'D0 = -1, all 32 bits', 'N Z, V = 0, C = 0');
  is('6204', 'BHI.B $1006', 'jumps to $1006 when C and Z are 0: higher, without sign', '');
  is('4E56 FFF8', 'LINK A6,#-8', 'puts A6 on the stack, A6 = SP, then SP - 8: room for local variables', '');
  assert.match(d68('4E73').note, /supervisor/);
  const st = d68('33FC 0777 FFFF 8240');                                    // the address bus has 24 lines, the QL's 20
  assert.deepStrictEqual([st.address, st.writes, h.where('atari-st', st.address).name], [0xFF8240, true, 'Video']);
  assert.strictEqual(h.where('amiga', d68('33FC 0F00 00DF F180', 0, '68000', 'amiga').address).name, 'Colours');
  assert.strictEqual(h.where('ql', d68('1039 0001 8021', 0, '68008', 'ql').address).name, 'Chips');
  assert.strictEqual(d68('41FA 0010').address, 0x1012);
  assert.match(d68('4EAE FDD8', 0, '68000', 'amiga').note, /library/);
  assert.match(h.restart('atari-st', d68('4E41').restart), /GEMDOS/);
  assert.match(h.restart('ql', d68('4E43', 0, '68008', 'ql').restart), /channel/);
  assert.match(h.restart('atari-st', d68('A00A').restart), /line-A/);
  assert.strictEqual(h.help('ql').calls, 'Traps');
  assert.deepStrictEqual(h.help('atari-st').restarts.map((r) => r.name)[0], 'TRAP #1');
});

test('68000: the names other disassemblers use; the bytes come from the memory', () => {
  for (const [n, s] of [['MOVEA.L', 'move.l $4.w,a6'], ['DBRA', 'dbf d0,$1000'], ['BCC.B', 'bhs.s $1000'], ['BCS.W', 'blo.w $1000'], ['ADDQ.L', 'addq.l #1,d0'], ['RTS', '4E75                 rts'], ['', 'dc.w $4AFB']]) assert.ok(cpuhelp.same('68000', n, s), n);
  assert.ok(!cpuhelp.same('68000', 'RTS', '4E71  nop'));
  assert.ok(!cpuhelp.same('Z80', 'LD', 'JR NZ,$8000') && cpuhelp.same('Z80', 'LD', 'LD A,B'));
  assert.ok(cpuhelp.fromMemory('68008') && !cpuhelp.fromMemory('Z80') && cpuhelp.longest('68000') === 10);
});

test('programs without a fixed place: what they take, once they are found', () => {
  assert.deepStrictEqual(relocate.segments({ size: 0x200 }, [0x12000]), [{ name: 'program', start: 0x12000, end: 0x121FF }]);
  const seg = relocate.segments({ hunks: [{ size: 0x100 }, { size: 0 }, { size: 0x40 }] }, [0xC01000, 0xC02000, 0x5000]);
  assert.deepStrictEqual(h.help('amiga', { segments: seg }).map.filter((r) => r.yours).map((r) => [r.name, r.yours]), [['Chip RAM', '$5000-$503F'], ['Slow RAM', '$C01000-$C010FF']]);
});
