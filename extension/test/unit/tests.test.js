'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../../src/tests');
const project = require('../../src/project');
const newproject = require('../../src/newproject');
const panel = require('../../src/panel');

const one = (t) => T.parse([{ name: 'x', expect: ['A'], ...t }], ['c64', 'cpc']);

test('parse takes good tests and says what is wrong with the others', () => {
  const r = T.parse([
    { name: 'starts', expect: 'READY' },
    { name: 'keys', keys: 'type AB; key RETURN', ms: 500, expect: ['OK', '/SCORE +[0-9]+/'], not: ['ERROR'], machines: ['c64'] },
  ], ['c64', 'cpc']);
  assert.deepStrictEqual(r.problems, []);
  assert.deepStrictEqual(r.tests[0], { name: 'starts', keys: '', ms: null, expect: ['READY'], not: [], machines: null, index: 0 });
  assert.deepStrictEqual(T.forMachine(r.tests, 'cpc').map((t) => t.name), ['starts']);
  assert.deepStrictEqual(T.forMachine(r.tests, 'c64').map((t) => t.name), ['starts', 'keys']);
  assert.deepStrictEqual(T.parse(undefined, []), { tests: [], problems: [] });
  const bad = (t, re) => { const x = one(t); assert.strictEqual(x.tests.length, 0, JSON.stringify(t)); assert.match(x.problems.join('\n'), re); };
  bad({ name: '' }, /no "name"/);
  bad({ expect: [] }, /nothing to look for/);
  bad({ expect: [7] }, /must be texts/);
  bad({ expect: ['/(/'] }, /no regular expression/);
  bad({ keys: 'hello' }, /key script/);
  bad({ keys: '' }, /key script/);
  bad({ ms: 0 }, /positive whole number/);
  bad({ machines: ['c46'] }, /some of the project's/);
  bad({ expects: ['A'] }, /unknown field "expects"/);
  assert.match(T.parse({}, []).problems[0], /must be a list/);
  assert.match(T.parse([3], []).problems[0], /number 1 is not an object/);
  assert.match(T.parse([{ name: 'a', expect: 'x' }, { name: 'a', expect: 'y' }], []).problems[0], /twice/);
});

test('a test begins where the shot stands: its time, its keys, then the test keys', () => {
  const t = one({ keys: 'type AB' }).tests[0];
  assert.deepStrictEqual(T.plan({ ms: 8000, keys: '' }, t), { ms: 8000 + 240 + 1500 + 500, keys: 'wait 8000ms; type AB; wait 1500ms' });
  // the shot's own keys are part of its time
  assert.deepStrictEqual(T.plan({ ms: 8000, keys: 'wait 3000ms; key SPACE;' }, t).keys, 'wait 3000ms; key SPACE; wait 4800ms; type AB; wait 1500ms');
  // a kit whose shot ms comes on top of the keys does not wait twice
  assert.strictEqual(T.plan({ ms: 8000, keys: '' }, t, true).ms, 100);
  // no keys: the shot itself; only another time: a run of its own
  assert.strictEqual(T.plan({ ms: 8000, keys: '' }, one({}).tests[0]), null);
  assert.strictEqual(T.plan({ ms: 8000, keys: '' }, one({ ms: 3000 }).tests[0]).keys, 'wait 8000ms; wait 3000ms');
  assert.match(T.plan({ ms: 8000, keys: 'abc' }, t).error, /no key script/);
  assert.strictEqual(T.duration('wait 500ms; wait 50; key RETURN 200ms; joy UP'), 500 + 1000 + 300 + 200);
});

test('check finds texts across line ends and without case', () => {
  const t = one({ expect: ['Every machine.', '**', '/caller [0-9]+/'], not: ['ERROR'] }).tests[0];
  assert.deepStrictEqual(T.check(t, 'on every\n   machine.\n**\nCaller 12'), { ok: true, text: '', missing: [], unwanted: [] });
  const r = T.check(t, 'every machine\nan error');
  assert.ok(!r.ok);
  assert.strictEqual(r.text, 'not on the screen: Every machine.\nnot on the screen: **\nnot on the screen: /caller [0-9]+/\nshould not be there: ERROR');
  assert.match(T.check(t, null).text, /no text screen/);
  assert.ok(!T.check(one({}).tests[0], '').ok, 'an empty screen fails');
  assert.strictEqual(T.summary([{ ok: true }, { ok: false }]), 'tests: 1 of 2 passed');
  assert.strictEqual(T.summary([{ ok: true }]), 'tests: 1 passed');
});

test('the project file: tests are read, problems are named, the line of a test is found', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-tests-'));
  try {
    const data = { retroworkbench: '0.1', name: 'x', machines: { c64: { program: 'a.prg' } }, tests: newproject.FIRST_TESTS };
    const text = JSON.stringify(data, null, 2);
    fs.writeFileSync(path.join(dir, project.FILE), text);
    const p = project.readProject(dir);
    assert.deepStrictEqual(p.problems, []);
    assert.deepStrictEqual(p.tests.map((t) => t.name), ['says hello', 'counts keys']);
    assert.match(text.split('\n')[T.lineOf(text, 'counts keys')], /"name": "counts keys"/);
    assert.strictEqual(T.lineOf('{}', 'x'), 0);
    assert.strictEqual(T.folderName(p.tests[1]), '2-counts-keys');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the first tests of a new project fit the program that make new writes', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../../template/core/main.c'), 'utf8');
  for (const s of newproject.FIRST_TESTS[0].expect) assert.ok(src.includes(s), s);
  assert.ok(src.includes('rp_print("*")') && src.includes('BYE'));
});

test('the card shows passed and failed tests, escaped, with the failed screen', () => {
  const s = { machine: 'c64', name: 'C64', state: 'ok', testsText: 'tests: 1 of 2 passed',
    tests: [{ name: 'a<b', ok: true, text: '' }, { name: 'two', ok: false, text: 'not on the screen: <X>', png: '/p/shot.png', txt: 'SCREEN' }] };
  const h = panel.html([s], { imageUri: (p) => `uri:${p}` });
  assert.match(h, /class="tests missed"/);
  assert.match(h, /a&lt;b/); assert.match(h, /not on the screen: &lt;X&gt;/); assert.match(h, /uri:\/p\/shot\.png/);
  assert.ok(!panel.html([{ ...s, state: 'running' }]).includes('class="tests'), 'not while the next one runs');
});
