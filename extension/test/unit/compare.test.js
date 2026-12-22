'use strict';
// Screens: excerpts of Quest of the Four's real shot.txt files (2026-12-22).
const test = require('node:test');
const assert = require('node:assert');
const C = require('../../src/compare');

const C64 = `

  quest of the four
    c64 + fujinet

 server 127.0.0.1:6540
   connecting...
   no connection
 reconnecting (9/30)...
`;
const APPLE = `QUEST OF THE FOUR
APPLE //E + FUJINET
SERVER 127.0.0.1:6540
CONNECTING...
NO CONNECTION
RECONNECTING (9/30)...
`;
const ZX = ` ?????????????\n ??????????????????\n ????????????????\n ??????????\n`;

test('case, spacing and line breaks do not count; the machine\'s own line does', () => {
  const r = C.compare(C64, APPLE);
  assert.strictEqual(r.state, 'differs');
  assert.deepStrictEqual(r.missing, ['c64 + fujinet']);
  assert.deepStrictEqual(r.extra, ['APPLE //E + FUJINET']);
  assert.ok(r.percent > 80 && r.percent < 100, String(r.percent));
});

test('ignore patterns take the machine-specific lines out: then the screens are the same', () => {
  const r = C.compare(C64, APPLE, { ignore: ['\\+ FUJINET$'] });
  assert.deepStrictEqual(r, { state: 'same', percent: 100, missing: [], extra: [] });
  assert.strictEqual(C.summary(r, 'C64'), 'vs C64: same text');
});

test('a line wrapped at another width still matches (32 against 40 columns)', () => {
  const ref = 'THE FULL MOON OPENS THE SEAL AND THE CORE IS FREE\n';
  const zx = 'THE FULL MOON OPENS THE SEAL AND\nTHE CORE IS FREE\n';
  assert.strictEqual(C.compare(ref, zx).state, 'same');
});

test('map rows and borders (no letter or digit) are left out', () => {
  const a = '########\n#..4...#\n--------\nHP: 20/20\n';
  assert.strictEqual(C.compare(a, '~~~~~~\n^^^^^^\nHP: 20/20\n').state, 'same');
});

test('question marks: unreadable, not 0 %', () => {
  const r = C.compare(C64, ZX);
  assert.strictEqual(r.state, 'unreadable');
  assert.match(C.summary(r, 'C64'), /unreadable/);
  assert.strictEqual(C.compare(ZX, C64).which, 'reference');
  assert.strictEqual(C.compare('WHAT? WHY?\n', 'WHAT? WHY?\n').state, 'same');  // a few ? in real text are fine
});

test('an empty text screen is reported as empty', () => {
  assert.strictEqual(C.compare(C64, '\n\n  \n').state, 'empty');
  assert.match(C.summary(C.compare(C64, ''), 'C64'), /the text screen is empty/);
  assert.match(C.summary(C.compare('', ''), 'C64'), /both text screens are empty/);
});

test('the summary lists at most five lines each', () => {
  const ref = Array.from({ length: 8 }, (_, i) => `LINE ${i} ALPHA`).join('\n');
  const other = Array.from({ length: 8 }, (_, i) => `ROW ${i} BETA`).join('\n');
  const s = C.summary(C.compare(ref, other), 'C64');
  assert.match(s, /missing here:\n {2}LINE 0 ALPHA/);
  assert.match(s, /\.\.\. 3 more\nonly here:/);
});

test('validate: reference must be a project machine, ignore valid patterns', () => {
  assert.deepStrictEqual(C.validate(undefined, ['c64']), []);
  assert.deepStrictEqual(C.validate({ reference: 'c64', ignore: ['FUJINET$'] }, ['c64', 'zx']), []);
  assert.match(C.validate({ reference: 'vic20' }, ['c64']).join(), /one of the project's machines \(c64\)/);
  assert.match(C.validate({ reference: 'c64', ignore: ['('] }, ['c64']).join(), /no valid pattern/);
  assert.match(C.validate('c64', ['c64']).join(), /must be an object/);
});
