'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { nextLine, BUDGET, OUTSIDE } = require('../../src/nextline');

// a machine that walks along a list of addresses; lines: { start: name }, end = no C line from there on
const machine = (path, lines, extra = {}) => {
  const starts = Object.keys(lines).map(Number).sort((a, b) => a - b);
  const lineAt = (a) => { const s = starts.filter((x) => x <= a).pop(); return s === undefined ? null : lines[s]; };
  let i = 0;
  const step = async () => { i++; if (i >= path.length) throw new Error('ran on'); return typeof path[i] === 'object' ? path[i] : { pc: path[i] }; };
  return { pc: path[0], over: step, out: null, lineAt, starts: new Set(starts.filter((x) => lines[x])), ...extra };
};
const L = { 10: 'main.c:1', 20: 'main.c:2', 30: 'main.c:3', 40: null, 100: 'main.c:9' };

test('the next line, not the next instruction', async () => {
  assert.deepStrictEqual(await nextLine(machine([10, 13, 16, 20, 23], L)), { pc: 20, why: 'line', steps: 3 });
});

test('from the middle of a line, and a jump over a line', async () => {
  assert.strictEqual((await nextLine(machine([13, 16, 30, 33], L))).pc, 30);
});

test('the end of a function: through the library back into the caller, on to the beginning of its next line', async () => {
  const r = await nextLine(machine([30, 33, 45, 46, 104, 106, 20], L));
  assert.deepStrictEqual(r, { pc: 20, why: 'line', steps: 6 });
});

test('a loop in one line: one press, one round', async () => {
  assert.deepStrictEqual(await nextLine(machine([10, 12, 14, 10, 12], L)), { pc: 10, why: 'line', steps: 3 });
  // started in the middle: once to its beginning, then around
  assert.strictEqual((await nextLine(machine([12, 14, 10, 12, 14, 10, 12], L))).steps, 5);
});

test('a line of several parts (for) does not stop at each part', async () => {
  const f = { 10: 'main.c:1', 14: 'main.c:1', 20: 'main.c:2' };
  assert.strictEqual((await nextLine(machine([10, 12, 14, 16, 20], f))).pc, 20);
});

test('a breakpoint in a called function stops there', async () => {
  assert.deepStrictEqual(await nextLine(machine([10, 105, 20], L, { breaks: new Set([105]) })), { pc: 105, why: 'breakpoint', steps: 1 });
});

test('a long way without a C line: step out, where the kit can', async () => {
  let outs = 0;
  const far = Array.from({ length: OUTSIDE + 20 }, (_, i) => 41 + (i % 9));
  const r = await nextLine(machine([10, ...far], L, { out: async () => { outs++; return { pc: 20 }; } }));
  assert.deepStrictEqual([r.pc, r.why, outs], [20, 'line', 1]);
});

test('a call that does not come back, a server that pauses it, a slow line, another button', async () => {
  assert.strictEqual((await nextLine(machine([10, { running: true }], L))).why, 'waiting');
  assert.deepStrictEqual(await nextLine(machine([10, { paused: 45, text: 'x' }], L)), { pc: 45, why: 'paused', text: 'x', steps: 1 });
  let t = 0;
  assert.strictEqual((await nextLine(machine(Array(99).fill(12), L, { now: () => (t += BUDGET / 9) }))).why, 'slow');
  assert.deepStrictEqual(await nextLine(machine([10, 12], L, { cancelled: () => true })), { pc: 10, why: 'cancelled', steps: 0 });
});
