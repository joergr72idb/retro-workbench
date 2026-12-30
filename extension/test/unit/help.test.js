'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const c = require('../../src/cpu6502');
const h = require('../../src/machinehelp');
const { cc65Segments } = require('../../src/memory');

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
