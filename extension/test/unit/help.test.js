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
const WIDE = { 'atari-st': 0x1000000, amiga: 0x1000000, ql: 0x100000, pc: 0x100000 };
const x86 = require('../../src/cpu8086');
test('memory maps: no hole, no overlap, every line has its book', () => {
  for (const [m, x] of Object.entries(h.MACHINES)) {
    let next = 0;
    for (const [from, to, name, , s] of x.areas) { assert.ok(WIDE[m] ? from >= next && to < WIDE[m] : from === next, `${m} ${name}`); assert.ok(to >= from); next = to + 1; assert.ok(h.BOOKS[s.book] && (s.pdf || !h.BOOKS[s.book].find || s.book === 'blitter'), `${m} ${name}`); }
    for (const [ports, name, , s] of x.ports || []) assert.ok(ports && name && h.BOOKS[s.book]);
    if (!WIDE[m]) assert.strictEqual(next, 0x10000, m);
    if (m === 'ql' || m === 'pc') assert.strictEqual(next, WIDE[m]);
    assert.ok(x.overview.every(([, , s]) => h.BOOKS[s.book] && (s.pdf || !h.BOOKS[s.book].find)), m);
  }
  assert.strictEqual(h.where('c64', 0xD418).name, 'SID');
  assert.strictEqual(h.where('atari-xl', 0xD01F).name, 'GTIA');
  assert.strictEqual(h.where('pc', 0xB8000).name, 'CGA picture');
  assert.strictEqual(h.where('msx', 0), null);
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
  assert.strictEqual(h.help('msx'), null);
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
  assert.ok(cpuhelp.knows('Z80') && cpuhelp.knows('6510') && cpuhelp.knows('68000') && cpuhelp.knows('68008') && !cpuhelp.knows('8080') && !cpuhelp.knows(undefined));
  assert.match(cpuhelp.page('Z80', 'cpc').legend, /microseconds/);
  assert.match(cpuhelp.page('Z80', 'zx-spectrum').legend, /T states/);
  assert.strictEqual(cpuhelp.page('8080', 'pc'), null);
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

test('8086 and 80286: every opcode of the book once, what an 8088 lacks is marked', () => {
  const cpu = '8086 code (runs on the emulated 286)', set = cpuhelp.list(cpu, 'pc'), by = new Map();
  assert.ok(cpuhelp.knows(cpu) && cpuhelp.knows('80286') && !x86.knows('68000') && !x86.knows('8080'));
  for (const r of set) for (const f of r.forms) for (const o of f.all.split(', ')) by.set(o, [...(by.get(o) || []), r.name]);
  assert.deepStrictEqual([...by].filter(([, v]) => v.length > 1), [['$F3', ['REP', 'REPE']]]);
  const first = new Set([...by.keys()].map((o) => parseInt(o.slice(1, 3), 16)));
  assert.deepStrictEqual([...Array(256).keys()].filter((n) => !first.has(n)), [0x64, 0x65, 0x66, 0x67, 0x82, 0xD6, 0xF1]);      // no instructions of the 286, or not in the book
  // $60-$6F and $C0, $C1, $C8, $C9 came with the 80186, $0F and $63 with the 286
  for (const r of set) for (const f of r.forms) for (const o of f.all.split(', ')) assert.strictEqual(/8088/.test(f.note), /^\$(6.|C[0189]|0F)/.test(o), `${r.name} ${o}`);
  const form = (n, x) => set.find((r) => r.name === n).forms.find((f) => f.form === x);
  assert.strictEqual(form('CMP', 'r/m,n').all, '$80/7, $81/7, $83/7');
  assert.strictEqual(form('MOV', 'r,n').op, '$B0..');
  assert.strictEqual(form('JB', 'near').cycles, '7/3');
  assert.strictEqual(set.find((r) => r.name === 'DEC').flags, 'O S Z A P');                // the carry stays
  assert.ok(set.every((r) => r.does && r.forms.every((f) => f.op && f.all)));
  const p = cpuhelp.page(cpu, 'pc');
  assert.strictEqual(p.cpu, '8086 and 80286');
  assert.strictEqual(cpuhelp.describe(cpu, [0x90], 'pc'), null);
  const h1 = h.help('pc', { segments: [{ name: 'program', start: 0x12340, end: 0x15000 }], pc: 0xF0010 });
  assert.strictEqual(h1.calls, 'Interrupts');
  assert.ok(h1.ports.length > 10 && /System Programmer/.test(h1.restarts.find((r) => r.name === 'INT 21h').source.text) && /PC AT/.test(h1.restarts.find((r) => r.name === 'INT 10h').source.text));
  assert.deepStrictEqual(h1.map.filter((r) => r.yours || r.pc).map((r) => [r.name, r.yours, r.pc]), [['RAM', '$12340-$15000', ''], ['BIOS', '', '$F0010']]);
});

test('an EXE: what it takes in the memory, with BSS and stack', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-exe-')), b = Buffer.alloc(0x250);
  b.write('MZ'); b.writeUInt16LE(0x50, 2); b.writeUInt16LE(2, 4); b.writeUInt16LE(2, 8); b.writeUInt16LE(0x10, 10);       // 0x250 bytes, a header of 0x20, 0x100 more behind
  fs.writeFileSync(path.join(d, 'GAME.EXE'), b); fs.writeFileSync(path.join(d, 'game.map'), '');
  const img = relocate.image('watcom-map', path.join(d, 'GAME.EXE'), path.join(d, 'game.map'), new Map([['main_', 0]]));
  assert.strictEqual(img.code.length, 0x230);
  assert.deepStrictEqual(relocate.segments(img, [0x12340]), [{ name: 'program', start: 0x12340, end: 0x12340 + 0x330 - 1 }]);
});

const t99 = require('../../src/cpu9900');
const dt = (s, at = 0xA000) => cpuhelp.describe('TMS9900', words(s), 'ti99-4a', at);
test('TMS9900: every word is an instruction of the book or none, the lengths and times of the data manual', () => {
  let n = 0;
  const size = new Map();
  for (let op = 0; op < 65536; op++) {
    const r = t99.decode([op >> 8, op & 255, 0x12, 0x34, 0x56, 0x78], 0xA000);
    assert.ok(r && r.does && r.size >= 2 && r.size <= 6 && r.size % 2 === 0 && r.c > 0 && r.m > 0, op.toString(16));
    if (!r.name) continue;
    n++; size.set(r.size, (size.get(r.size) || 0) + 1);
    assert.ok(t99.SET[r.name], r.name);
  }
  const l = cpuhelp.list('TMS9900', 'ti99-4a');
  assert.deepStrictEqual([l.length, l.reduce((k, x) => k + x.forms[0].n, 0)], [70, n]);          // 69 instructions and NOP
  for (const [w, c] of [['A0C1', '14 clocks + 4 for each slow one of 4'], ['8081', '14 clocks + 4 for each slow one of 3'], ['C820 2080 2082', '30 clocks + 4 for each slow one of 6'], ['D0B1', '20 clocks + 4 for each slow one of 6'], ['C0B1', '22 clocks + 4 for each slow one of 6'],
    ['0A11', '14 clocks + 4 for each slow one of 3'], ['0A01', '22-52 clocks + 4 for each slow one of 4'], ['3441', '42 clocks + 4 for each slow one of 4'], ['3601', '44 clocks'], ['3641', '58 clocks'], ['3401', '60 clocks'], ['0300 0002', '16 clocks'], ['0420 A000', '34 clocks + 4 for each slow one of 7'],
    ['1302', '8 clocks, 10 when it jumps; + 4 when its memory access is a slow one'], ['1000', '10 clocks'], ['0501', '12 clocks'], ['3C41', '92-124 clocks']]) assert.ok(dt(w).cycles.startsWith(c), `${w}: ${dt(w).cycles}`);
});

test('TMS9900: what an instruction does, its flags and addresses', () => {
  for (const [w, name, form, does, flags] of [['C04B', 'MOV', 'R11,R1', 'copies R11 to R1', 'L> A> EQ'], ['C082', 'MOV', 'R2,R2', 'only sets the flags: how is R2 to 0?', 'L> A> EQ'], ['045B', 'B', '*R11', 'returns from the subroutine: jumps to the address in R11', ''],
    ['D801 8C02', 'MOVB', 'R1,@>8C02', 'copies the high byte of R1 to the byte at >8C02', 'L> A> EQ OP'], ['6081', 'S', 'R1,R2', 'R2 = itself - R1', 'L> A> EQ C OV'], ['022A FFFE', 'AI', 'R10,>FFFE', 'takes 2 from R10', 'L> A> EQ C OV'],
    ['C0A1 FFFC', 'MOV', '@>FFFC(R1),R2', 'copies the word at R1 - 4 to R2', 'L> A> EQ'], ['C0A1 0004', 'MOV', '@>0004(R1),R2', 'copies the word at R1 + 4 to R2', 'L> A> EQ'], ['DC72', 'MOVB', '*R2+,*R1+', 'copies the byte at R2 to the byte at R1; then R2 + 1; then R1 + 1', 'L> A> EQ OP'],
    ['1F02', 'TB', '2', 'EQ = the CRU bit at R12 + 4', 'EQ'], ['1DFF', 'SBO', '-1', 'sets the CRU bit at R12 - 2 to 1', ''], ['3081', 'LDCR', 'R1,2', 'sends the lowest 2 bits of the high byte of R1 to the CRU, from the address in R12 on', 'L> A> EQ OP'], ['10FF', 'JMP', '>A000', 'jumps always', '']])
    { const r = dt(w); assert.deepStrictEqual([r.name, r.form, r.does, r.flags], [name, form, does, flags], w); }
  assert.deepStrictEqual([dt('C820 2080 2082').address, dt('C820 2080 2082').writes, dt('8820 2080 2082').writes], [0x2082, true, false]);
  assert.match(dt('D801 8C00').note, /reads the place first/);
  assert.match(dt('0340').note, /not for the TI-99/);
  assert.deepStrictEqual([dt('0000').name, dt('0320').name, dt('C820 2080')], [null, null, null]);
  for (const [n, s] of [['B', '04 5B              b *R11'], ['NOP', '10 00   jmp >0076'], ['MOVB', 'movb *R13,R9'], ['S', '60 81   s R1,R2']]) assert.ok(cpuhelp.same('TMS9900', n, s), s);
  assert.ok(!cpuhelp.same('TMS9900', 'S', 'sb R1,R2') && !cpuhelp.same('TMS9900', 'MOV', 'D2 5D   movb *R13,R9'));
  assert.ok(cpuhelp.longest('TMS9900') === 6 && !cpuhelp.fromMemory('TMS9900') && !cpuhelp.knows('TMS9995'));
});

test('the TI-99/4A page: calls of its ROM, CRU, the program from the map of GNU ld', () => {
  assert.match(h.restart('ti99-4a', dt('06A0 000E').restart), /key routine/);
  assert.strictEqual(h.restart('ti99-4a', dt('06A0 A100').restart), '');
  assert.match(h.restart('ti99-4a', dt('2C41').restart), /free for a program/);
  assert.strictEqual(h.where('ti99-4a', 0x8C02).name, 'Picture: write');
  const seg = segments({ read: 'ld-map' }, '.text           0x0000a000     0x11ba\n .text          0x0000a000      0x100 x.o\n.data           0x00002080       0x14\n.bss            0x00002094      0x124\n');
  assert.deepStrictEqual(seg, [{ name: '.data', start: 0x2080, end: 0x2093 }, { name: '.bss', start: 0x2094, end: 0x21B7 }, { name: '.text', start: 0xA000, end: 0xB1B9 }]);
  const p = h.help('ti99-4a', { segments: seg, pc: 0x8300 });
  assert.deepStrictEqual(p.map.filter((r) => r.yours || r.pc).map((r) => [r.name, r.yours, r.pc]), [['32K card, low part', '$2080-$21B7', ''], ['Small RAM', '', '$8300'], ['32K card, high part', '$A000-$B1B9', '']]);
  assert.ok(p.calls === 'Calls' && p.restarts.length === 4 && p.ports.length === 2 && /Intern/.test(p.restarts[0].source.text));
});
