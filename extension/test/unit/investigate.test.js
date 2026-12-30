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
