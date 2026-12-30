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
