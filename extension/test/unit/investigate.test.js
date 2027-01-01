'use strict';
const test = require('node:test');
const assert = require('node:assert');
const I = require('../../src/investigate');

const machine = () => { const m = new Uint8Array(65536); return { m, read: async (a, n) => Array.from(m.slice(a, a + n)), write: async (a, b) => { m.set(b, a); } }; };
const snap = (x) => I.snapshot('atari-xl', x.read);

test('search: lives found in a few rounds, by value', async () => {
  const x = machine();
  x.m[0x80] = 3; x.m[0x2000] = 3; x.m[0x3000] = 3;
  let r = I.search(null, await snap(x), 'is', 3, 1);
  assert.deepStrictEqual(r.hits, [0x80, 0x2000, 0x3000]);
  x.m[0x80] = 2; x.m[0x3000] = 7;
  r = I.search(r, await snap(x), 'is', 2);
  assert.deepStrictEqual(r.hits, [0x80]);
  assert.strictEqual(I.valueAt(r, 0x80), 2);
});

test('search: a value nobody knows, by how it moves; two bytes', async () => {
  const x = machine();
  x.m[0x4000] = 200; x.m[0x4001] = 5;
  let r = I.search(null, await snap(x), 'any', null, 1);
  assert.strictEqual(r.hits.length, 0xC000);
  x.m[0x4000] = 190; x.m[0x4001] = 6;
  r = I.search(r, await snap(x), 'down');
  assert.deepStrictEqual(r.hits, [0x4000]);
  assert.deepStrictEqual(I.search(r, await snap(x), 'same').hits, [0x4000]);
  assert.deepStrictEqual(I.search(r, await snap(x), 'changed').hits, []);
  x.m[0x5000] = 0x34; x.m[0x5001] = 0x12;
  assert.deepStrictEqual(I.search(null, await snap(x), 'is', 0x1234, 2).hits, [0x5000], 'low byte first');
  assert.throws(() => I.search(null, r.images, 'down'), /begins with a value/);
  assert.throws(() => I.search(null, r.images, 'is', 256, 1), /0 to 255/);
  assert.throws(() => I.search(null, r.images, 'is', NaN, 1), /0 to 255/);
});

test('snapshot: a short answer is an error, not zeros', async () => {
  await assert.rejects(I.snapshot('atari-xl', async (a, n) => Array(a ? n - 1 : n).fill(0)), /\$1000 could not be read/);
});

test('parseBytes: hex bytes and =value', () => {
  assert.deepStrictEqual(I.parseBytes('A9 00 EA'), [0xA9, 0, 0xEA]);
  assert.deepStrictEqual(I.parseBytes('$A9,$0'), [0xA9, 0]);
  assert.deepStrictEqual(I.parseBytes('a900ea'), [0xA9, 0, 0xEA]);
  assert.deepStrictEqual(I.parseBytes('=9'), [9]);
  assert.deepStrictEqual(I.parseBytes('=9', 2), [9, 0]);
  assert.deepStrictEqual(I.parseBytes('=1000'), [0xE8, 3]);
  for (const t of ['', 'LDA', '123', '=70000', '= x', '-1']) assert.throws(() => I.parseBytes(t), undefined, t);
});

test('disarm: as long as before; a load brings 0; never a return, a jump or half of a stack pair', () => {
  assert.deepStrictEqual(I.disarm([0xAD, 0x0C, 0xD0]), { bytes: [0xA9, 0, 0xEA], what: 'loads 0' });
  assert.deepStrictEqual(I.disarm([0xAE, 0x04, 0xD0]).bytes, [0xA2, 0, 0xEA]);
  assert.deepStrictEqual(I.disarm([0xA5, 0x80, 0x60]).bytes, [0xA9, 0]);
  assert.deepStrictEqual(I.disarm([0xCE, 0x00, 0x20]).bytes, [0xEA, 0xEA, 0xEA]);
  assert.deepStrictEqual(I.disarm([0xC6, 0x80]).bytes, [0xEA, 0xEA]);
  assert.deepStrictEqual(I.disarm([0xF0, 0x05]).bytes, [0xEA, 0xEA]);
  assert.deepStrictEqual(I.disarm([0xCA]).bytes, [0xEA]);
  assert.deepStrictEqual(I.disarm([0x20, 0, 0x40]).what, 'does not call it any more');
  for (const op of [0x60, 0x40, 0x4C, 0x6C, 0x00, 0x48, 0x68, 0xEA, 0x02, 0x03]) assert.strictEqual(I.disarm([op, 0, 0]), null, op.toString(16));
});

test('disarm on the 65C02: every opcode as long as before, what the 6502 has as there, its own by their kind', () => {
  const { table, MODES } = require('../../src/cpu6502'), d = (...b) => I.disarm(b, '65C02');
  assert.deepStrictEqual(d(0xB2, 0x80), { bytes: [0xA9, 0], what: 'loads 0' });          // LDA (zp)
  assert.deepStrictEqual(d(0x9C, 0x00, 0x03).bytes, [0xEA, 0xEA, 0xEA]);                 // STZ abs
  assert.deepStrictEqual(d(0x64, 0x80, 0x60).bytes, [0xEA, 0xEA]);
  assert.deepStrictEqual(d(0x3A).bytes, [0xEA]);                                         // DEC A
  assert.deepStrictEqual(d(0xAD, 0x00, 0x03), { bytes: [0xA9, 0, 0xEA], what: 'loads 0' });
  const none = [];
  for (let op = 0; op < 256; op++) {
    const r = table('65C02').get(op), x = d(op, 0x12, 0x34);
    if (!r) assert.strictEqual(x, null, op.toString(16));
    else if (!x) none.push(r.name);
    else {
      assert.strictEqual(x.bytes.length, MODES[r.mode][1], r.name);
      assert.strictEqual(d(...[op, 0x12, 0x34].slice(0, MODES[r.mode][1] - 1)), null, `${r.name} cut off`);
      if (table('6502').has(op)) assert.deepStrictEqual(x, I.disarm([op, 0x12, 0x34]));
    }
  }
  assert.deepStrictEqual([...new Set(none)].sort(), ['BRA', 'BRK', 'JMP', 'NOP', 'PHA', 'PHP', 'PHX', 'PHY', 'PLA', 'PLP', 'PLX', 'PLY', 'RTI', 'RTS']);
});

test('the Apple II: main memory and the language card, never the soft switches', () => {
  assert.match(I.refuse('apple2', 0xBFFF, 2), /hardware/);
  assert.match(I.refuse('apple2', 0xCFFF, 2), /hardware/);
  for (const a of [0, 0x300, 0xBFFF, 0xD000, 0xFFFF]) assert.strictEqual(I.refuse('apple2', a, 1), null);
  assert.match(I.underText('apple2', 0x400), /auxiliary/);
  assert.match(I.underText('apple2', 0xD000), /under the ROM/);
  assert.match(I.underText('c64', 0xA000), /under the ROM/);
});

test('refuse: the hardware registers and what is outside', () => {
  assert.match(I.refuse('atari-xl', 0xD00C, 1), /instruction that reads/);
  assert.match(I.refuse('atari-xl', 0xCFFF, 2), /hardware/);
  assert.strictEqual(I.refuse('atari-xl', 0xCFFF, 1), null);
  assert.match(I.refuse('atari-xl', 0xFFFF, 2), /outside/);
});

test('history: the addresses of the Atari\'s list; the section is there only where it works', () => {
  const { history } = require('../../src/debugtext');
  assert.deepStrictEqual(history('H\n255 101 2607: 60        RTS\n255 107 20CF: AD 0C D0  LDA $D00C   ;P0PL\n'), [0x2607, 0x20CF]);
  assert.deepStrictEqual(history('no list'), []);
  assert.deepStrictEqual(history('.C:092c  F0 F1       BEQ $091F      A:01 X:01 Y:01 SP:f4 ..-...ZC     12068772\n.C:091f  20 E6 0B    JSR $0BE6      A:01 X:01 Y:01 SP:f4 ..-...ZC     12068775'), [0x092C, 0x091F]);
  const { html, capabilities } = require('../../src/inspector');
  const caps = capabilities([{ name: 'read_memory' }, { name: 'write_memory' }, { name: 'breakpoint', inputSchema: { properties: { watch: {} } } }]);
  assert.ok(caps.write && caps.watchpoint);
  const page = (investigate) => html({ name: 'X', machine: 'x', caps, investigate, nonce: 'n', cspSource: 's' });
  assert.match(page(true), /<h3[^>]*>Investigator</);
  assert.doesNotMatch(page(false), /<h3[^>]*>Investigator</);
});

test('changes: made, taken back in any order that is safe', async () => {
  const x = machine(), c = new I.Changes();
  x.m.set([0xAD, 0x0C, 0xD0], 0x2000);
  const a = await c.apply(0x2000, [0xA9, 0, 0xEA], x.read, x.write, 'loads 0');
  const b = await c.apply(0x2002, [0x60], x.read, x.write);
  assert.deepStrictEqual(c.rows()[0], { id: a.id, address: '$2000', old: 'AD 0C D0', now: 'A9 00 EA', note: 'loads 0' });
  await assert.rejects(c.undo(a.id, x.write), /later change at \$2002/);
  await c.undo(b.id, x.write); await c.undo(a.id, x.write);
  assert.deepStrictEqual(Array.from(x.m.slice(0x2000, 0x2003)), [0xAD, 0x0C, 0xD0]);
  assert.deepStrictEqual(c.rows(), []);
  await assert.rejects(c.apply(0xE000, [1], x.read, async () => {}), /did not take/);
  assert.deepStrictEqual(c.rows(), [], 'a change that failed is not in the list');
});

test('the C64: the RAM under the ROMs is searched, the chips and the processor port are not', async () => {
  const x = machine(), blocks = [];
  x.m[0xE100] = 9; x.m[0xD020] = 9; x.m[0x0001] = 9; x.m[0x0002] = 9;
  const s = await I.snapshot('c64', async (a, n) => { blocks.push(n); return x.read(a, n); });
  assert.deepStrictEqual(I.search(null, s, 'is', 9, 1).hits, [0x0002, 0xE100]);
  assert.ok(Math.max(...blocks) <= 4096);
  assert.match(I.refuse('c64', 0xD01E, 1), /instruction that reads/);
  assert.match(I.refuse('c64', 0x0001, 1), /hardware/);
  assert.strictEqual(I.refuse('c64', 0x0002, 1), null);
  assert.strictEqual(I.refuse('c64', 0xE000, 3), null);
});

test('the Z80: every instruction disarmed is as long as before; none that would leave the stack or the path wrong', () => {
  const { decode } = require('../../src/cpuz80');
  const d = (...b) => I.disarm(b, 'Z80');
  assert.deepStrictEqual(d(0x3A, 0x00, 0x90, 0xFE), { bytes: [0x3E, 0, 0], what: 'loads 0' });
  assert.deepStrictEqual(d(0x2A, 0x00, 0x90, 0).bytes, [0x21, 0, 0]);
  assert.deepStrictEqual(d(0xED, 0x5B, 0x00, 0x90).bytes, [0x11, 0, 0, 0]);
  assert.deepStrictEqual(d(0xED, 0x6B, 0x00, 0x90).bytes, [0x21, 0, 0, 0]);
  assert.deepStrictEqual(d(0xFD, 0x2A, 0x00, 0x90).bytes, [0xFD, 0x21, 0, 0]);
  assert.deepStrictEqual(d(0xDD, 0x7E, 0x05, 0).bytes, [0x3E, 0, 0]);
  assert.deepStrictEqual(d(0xDD, 0x66, 0x05, 0).bytes, [0x26, 0, 0]);
  assert.deepStrictEqual(d(0x7E, 0, 0, 0), { bytes: [0xAF], what: 'A = 0, the flags change too' });
  assert.deepStrictEqual(d(0x35, 0, 0, 0), { bytes: [0], what: 'does nothing' });
  assert.deepStrictEqual(d(0xDD, 0x35, 0x02, 0).bytes, [0, 0, 0]);
  assert.deepStrictEqual(d(0x32, 0, 0x90, 0).bytes, [0, 0, 0]);
  assert.deepStrictEqual(d(0xED, 0xB0, 0, 0).bytes, [0, 0]);
  assert.deepStrictEqual(d(0xCD, 0, 0x90, 0).what, 'does not call it any more');
  assert.deepStrictEqual(d(0x28, 5, 0, 0).bytes, [0, 0]);
  assert.deepStrictEqual(d(0xC8, 0, 0, 0).bytes, [0]);
  for (const b of [[0], [0x76], [0xC9], [0xC3], [0x18], [0xE9], [0xDD, 0xE9], [0xC5], [0xE1], [0xDD, 0xE5], [0xE3], [0xF9], [0x31], [0x33], [0x3B], [0xED, 0x7B], [0xCF], [0xD9], [0x08], [0xEB],
    [0xF3], [0xFB], [0xED, 0x4D], [0xED, 0x45], [0xED, 0x56], [0xDB, 0xFE], [0x46], [0xDD, 0xDD]]) assert.strictEqual(d(...b, ...Array(4 - b.length).fill(0)), null, b.map((x) => x.toString(16)).join(' '));
  let n = 0;
  for (let i = 0; i < 65536; i++) {
    const b = [i >> 8, i & 255, 0x12, 0x34], x = I.disarm(b, 'Z80'), r = decode(b);
    if (!x) continue;
    n++;
    assert.strictEqual(x.bytes.length, r.size, b.join(' '));
    for (let at = 0; at < x.bytes.length;) { const y = decode([...x.bytes.slice(at), 0, 0, 0]); assert.ok(y && !y.address, b.join(' ')); at += y.size; assert.ok(at <= x.bytes.length); }
  }
  assert.ok(n > 30000);
});

test('the ZX Spectrum: the ROM is not searched and not changed', async () => {
  const x = machine();
  x.m[0x100] = 9; x.m[0x4000] = 9; x.m[0xFFFF] = 9;
  assert.deepStrictEqual(I.search(null, await I.snapshot('zx-spectrum', x.read), 'is', 9, 1).hits, [0x4000, 0xFFFF]);
  assert.match(I.refuse('zx-spectrum', 0x3FFF, 1), /are the ROM/);
  assert.strictEqual(I.refuse('zx-spectrum', 0x4000, 1), null);
});

test('the CPC: what a ROM hides stays in the search as it was seen last', async () => {
  const x = machine();
  let off = [];
  const read = async (a, n) => { if (off.includes(a & 0xC000)) throw new Error('error: a ROM lies over it right now'); return x.read(a, n); };
  const snap = () => I.snapshot('cpc', read);
  for (const a of [0x100, 0x5000, 0xC100]) x.m[a] = 9;
  off = [0xC000];
  let s = await snap(), r = I.search(null, s, 'is', 9, 1);
  assert.strictEqual(I.hiddenIn(s), '$C000-$FFFF');
  assert.deepStrictEqual(r.hits, [0x100, 0x5000]);
  off = [0];
  x.m[0x100] = 8; x.m[0x5000] = 8;
  r = I.search(r, await snap(), 'down');
  assert.deepStrictEqual(r.hits, [0x100, 0x5000]);
  assert.strictEqual(I.valueAt(r, 0x100), 9, 'the value seen last');
  off = [];
  r = I.search(r, await snap(), 'is', 8);
  assert.deepStrictEqual(r.hits, [0x100, 0x5000]);
  assert.strictEqual(I.valueAt(r, 0x100), 8);
  await assert.rejects(I.snapshot('cpc', async () => { throw new Error('no emulator'); }), /no emulator/);
  assert.match(require('../../src/debugtext').watchOf('{"pc":1,"reason":"Watchpoint: write &9F00 <- &05 (instruction at &41ab)"}'), /^\$9F00 is written by the instruction at \$41AB$/);
});

/** A machine with 24 bits of addresses, only what is written there is not 0. */
const wide = () => { const m = new Map(); return { m, read: async (a, n) => Array.from({ length: n }, (_, i) => m.get(a + i) || 0) }; };

test('the 68000 machines: the high byte first, words at even addresses, all of their RAM', async () => {
  for (const [machine, spots] of [['atari-st', [0x8, 0xFFFFE]], ['amiga', [0x0, 0xC7FFFE]], ['ql', [0x20000, 0xFFFFE]]]) {
    const x = wide();
    for (const a of spots) { x.m.set(a, 1); x.m.set(a + 1, 44); }
    x.m.set(0x30001, 1); x.m.set(0x30002, 44);                    // an odd address: no word there
    let r = I.search(null, await I.snapshot(machine, x.read), 'is', 300, 2, true);
    assert.deepStrictEqual(r.hits, spots, machine);
    assert.strictEqual(I.valueAt(r, spots[1]), 300);
    x.m.set(spots[0] + 1, 43);
    r = I.search(r, await I.snapshot(machine, x.read), 'down');
    assert.deepStrictEqual(r.hits, [spots[0]]);
    assert.strictEqual(I.valueAt(r, spots[0]), 299);
  }
  assert.deepStrictEqual(I.parseBytes('=300', 2, true), [1, 44]);
  assert.deepStrictEqual(I.parseBytes('=300', 2), [44, 1]);
  assert.deepStrictEqual(I.parseBytes('=300', 1, true), [1, 44]);
});

test('refuse on the new four: chips, ROM, no memory, the end of the addresses', () => {
  for (const [m, a, why] of [['atari-st', 0xFF8240, /hardware/], ['atari-st', 0xE00000, /ROM/], ['atari-st', 0x200000, /no memory/], ['amiga', 0xDFF180, /hardware/], ['amiga', 0xBFE001, /hardware/],
    ['amiga', 0xF80000, /ROM/], ['amiga', 0x100000, /no memory/], ['ql', 0x18063, /hardware/], ['ql', 0x100, /ROM/], ['pc', 0xF0000, /ROM/], ['pc', 0xB8000, /no memory/], ['ql', 0x100000, /outside/], ['pc', 0x100000, /outside/],
    ['atari-st', 0x1000000, /outside/]]) assert.match(String(I.refuse(m, a, 1)), why, `${m} ${a.toString(16)}`);
  for (const [m, a] of [['atari-st', 0xFFFFF], ['amiga', 0xC00000], ['ql', 0x28000], ['pc', 0x9FFFF]]) assert.strictEqual(I.refuse(m, a, 1), null, m);
});

test('the 68000: every opcode disarmed is as long as before and still an instruction; never a jump, a return or the stack', () => {
  const { decode } = require('../../src/cpu68000'), d = (...w) => I.disarm(w.flatMap((x) => [x >> 8, x & 255]), '68000');
  const hexOf = (x) => x && x.bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  assert.strictEqual(hexOf(d(0x5379, 0x0001, 0xBEDA)), '4E714E714E71');         // SUBQ.W #1,$1BEDA
  assert.strictEqual(hexOf(d(0x3039, 0x0001, 0xBEDA)), '42404E714E71');         // MOVE.W $1BEDA,D0
  assert.strictEqual(hexOf(d(0x33C0, 0x0001, 0xBEDA)), '4E714E714E71');         // MOVE.W D0,$1BEDA
  assert.strictEqual(hexOf(d(0x6100, 0x0010)), '4E714E71');                     // BSR
  for (const w of [0x4E75, 0x4E73, 0x4E77, 0x4E71, 0x4EF9, 0x6000, 0x4E40, 0x4E72, 0x2F00, 0x201F, 0x207C, 0x4E56, 0x4E5E, 0x46FC, 0x4FEF]) assert.strictEqual(d(w, 0x0010, 0x0020), null, w.toString(16));
  let n = 0;
  for (let op = 0; op < 65536; op++) {
    const b = [op >> 8, op & 255, 0, 0x10, 0, 0x20, 0, 0x30, 0, 0x40], x = I.disarm(b, '68000'), r = decode(b);
    if (!x) continue;
    n++;
    assert.strictEqual(x.bytes.length, r.size, op.toString(16));
    for (let at = 0; at < x.bytes.length;) { const y = decode([...x.bytes.slice(at), 0, 0, 0, 0, 0, 0, 0, 0]); assert.ok(y && y.size, op.toString(16)); at += y.size; assert.ok(at <= x.bytes.length); }
  }
  assert.ok(n > 10000, `${n}`);
});

test('the 8086: lengths, and what is disarmed stays as long; never a jump, a return, the stack or a segment', () => {
  const { length } = require('../../src/cpu8086'), d = (...b) => I.disarm([...b, 0x90, 0x90, 0x90, 0x90, 0x90, 0x90, 0x90, 0x90], '8086');
  for (const [n, ...b] of [[1, 0x90], [2, 0xB0, 1], [3, 0xB8, 1, 2], [5, 0x83, 0x06, 0x96, 0, 0xFF], [6, 0xC7, 0x06, 0x98, 0, 0x30, 0], [6, 0x26, 0xC6, 0x06, 0, 0, 1], [3, 0x8B, 0x46, 0xFE], [4, 0x8B, 0x86, 0, 1], [5, 0x9A, 0, 0, 0, 0],
    [2, 0xF3, 0xA4], [3, 0xF6, 0xC3, 1], [2, 0xF6, 0xDB], [4, 0xF7, 0xC3, 1, 2]]) assert.strictEqual(length([...b, 0, 0, 0, 0, 0, 0]), n, b.map((x) => x.toString(16)).join(' '));
  assert.deepStrictEqual(d(0x83, 0x06, 0x96, 0, 0xFF).bytes, [0x90, 0x90, 0x90, 0x90, 0x90]);       // ADD word [0x96],-1
  assert.deepStrictEqual(d(0xFF, 0x0E, 0x96, 0).bytes, [0x90, 0x90, 0x90, 0x90]);                     // DEC word [0x96]
  assert.deepStrictEqual(d(0xA1, 0x96, 0).bytes, [0xB8, 0, 0]);                                      // MOV AX,[0x96]
  assert.strictEqual(d(0xE8, 1, 2).what, 'does not call it any more');
  for (const b of [[0xC3], [0xCB], [0xCF], [0xCD, 0x21], [0xEB, 5], [0xE9, 5, 0], [0x50], [0x58], [0x1E], [0x8E, 0xD8], [0xC4, 6, 0, 0], [0xFA], [0xFC], [0x90], [0xF4], [0x83, 0xC4, 2], [0x8B, 0xE5]]) assert.strictEqual(d(...b), null, b.map((x) => x.toString(16)).join(' '));
  let n = 0;
  for (let i = 0; i < 65536; i++) {
    const b = [i >> 8, i & 255, 0x12, 0x34, 0x56, 0x78, 0x9A, 0xBC, 0xDE, 0xF0], x = I.disarm(b, '8086');
    if (!x) continue;
    n++;
    assert.strictEqual(x.bytes.length, length(b), b.join(' '));
    for (let at = 0; at < x.bytes.length;) { const y = length([...x.bytes.slice(at), 0, 0, 0, 0, 0, 0, 0, 0]); assert.ok(y > 0); at += y; assert.ok(at <= x.bytes.length, b.join(' ')); }
  }
  assert.ok(n > 10000, `${n}`);
});

test('the TI-99/4A: every opcode disarmed is as long as before and still an instruction; never a jump, the stack or the way back', () => {
  const { decode } = require('../../src/cpu9900'), d = (...w) => I.disarm(w.flatMap((x) => [x >> 8, x & 255]), 'TMS9900');
  const hexOf = (x) => x && x.bytes.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  for (const [want, ...w] of [['10001000', 0x0620, 0x2080], ['02010000', 0xC060, 0x2080], ['10001000', 0xC801, 0x2080], ['6041', 0xC052], ['70411000', 0xD060, 0x2080], ['7041', 0xD052], ['05C2', 0xA072], ['0582', 0xB072], ['10001000', 0x06A0, 0xA100], ['1000', 0x1302], ['100010001000', 0xC820, 0x2080, 0x2082]])
    assert.strictEqual(hexOf(d(...w)), want, w.map((x) => x.toString(16)).join(' '));
  assert.deepStrictEqual([d(0x06A0, 0xA100).what, d(0xC060, 0x2080).what, d(0xA072).what], ['does not call it any more', 'loads 0', 'only moves R2 on']);
  // B *R11, JMP, NOP, RTWP, LWPI, LIMI, AI R10, DECT R10, MOV R11,*R10, MOV *R10+,R11, MOV *R2+,R1, STCR, TB, SWPB, no instruction
  for (const w of [[0x045B], [0x10FE], [0x1000], [0x0380], [0x02E0, 0x8300], [0x0300, 2], [0x022A, 0xFFFC], [0x064A], [0xC68B], [0xC2FA], [0xC072], [0x3441], [0x1F02], [0x06C1], [0]]) assert.strictEqual(d(...w), null, w[0].toString(16));
  let n = 0;
  for (let op = 0; op < 65536; op++) {
    const b = [op >> 8, op & 255, 0x20, 0x80, 0x20, 0x82], x = I.disarm(b, 'TMS9900'), r = decode(b);
    if (!x) continue;
    n++;
    assert.strictEqual(x.bytes.length, r.size, op.toString(16));
    for (let at = 0; at < x.bytes.length;) { const y = decode([...x.bytes.slice(at), 0, 0, 0, 0]); assert.ok(y.name, op.toString(16)); at += y.size; assert.ok(at <= x.bytes.length); }
  }
  assert.ok(n > 10000, `${n}`);
  for (const [a, why] of [[0x8C02, /hardware/], [0x6000, /ROM/], [0x0100, /ROM/], [0x8000, /no memory/], [0x10000, /outside/]]) assert.match(String(I.refuse('ti99-4a', a, 1)), why, a.toString(16));
  for (const a of [0x2080, 0x8300, 0xA000, 0xFFFF]) assert.strictEqual(I.refuse('ti99-4a', a, 1), null);
});
