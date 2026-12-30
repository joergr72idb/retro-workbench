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

test('memory maps: no hole, no overlap, every line has its book', () => {
  for (const [m, x] of Object.entries(h.MACHINES)) {
    let next = 0;
    for (const [from, to, name, , s] of x.areas) { assert.strictEqual(from, next, `${m} ${name}`); assert.ok(to >= from); next = to + 1; assert.ok(h.BOOKS[s.book] && s.pdf); }
    for (const [ports, name, , s] of x.ports || []) assert.ok(ports && name && h.BOOKS[s.book]);
    assert.strictEqual(next, 0x10000, m);
    assert.ok(x.overview.every(([, , s]) => h.BOOKS[s.book] && s.pdf));
  }
  assert.strictEqual(h.where('c64', 0xD418).name, 'SID');
  assert.strictEqual(h.where('atari-xl', 0xD01F).name, 'GTIA');
  assert.strictEqual(h.where('ql', 0), null);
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
  assert.strictEqual(h.help('ql'), null);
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
  assert.ok(cpuhelp.knows('Z80') && cpuhelp.knows('6510') && !cpuhelp.knows('68000') && !cpuhelp.knows(undefined));
  assert.match(cpuhelp.page('Z80', 'cpc').legend, /microseconds/);
  assert.match(cpuhelp.page('Z80', 'zx-spectrum').legend, /T states/);
  assert.strictEqual(cpuhelp.page('68000', 'amiga'), null);
  assert.deepStrictEqual(cpuhelp.lineBytes('A9 00     LDA #$00'), [0xA9, 0]);
  assert.deepStrictEqual(cpuhelp.lineBytes('ADD A,B'), []);
  assert.deepStrictEqual(cpuhelp.lineBytes('DEC BC'), []);
});
