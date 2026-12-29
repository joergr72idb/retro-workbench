'use strict';
const { test } = require('node:test'), assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const F = require('../../src/freezes'), { Changes } = require('../../src/investigate'), { html, capabilities } = require('../../src/inspector');

test('freezes: kept, listed newest first, read, removed; half ones and strange names left out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-'));
  try {
    assert.deepStrictEqual(F.list(path.join(dir, 'none')), []);
    const when = new Date(2026, 11, 29, 18, 42, 10), ids = [];
    for (let i = 0; i < 11; i++) { const id = F.newId(dir, when); fs.writeFileSync(F.files(dir, id).state, 'x'); F.keep(dir, id, { name: ` n${i} `, program: 'p', changes: [{ addr: 1, old: [2], bytes: [3], note: '' }] }); ids.push(id); }
    assert.deepStrictEqual(ids.slice(0, 2), ['20261229-184210', '20261229-184210-2']);
    assert.deepStrictEqual(F.list(dir)[0], { id: '20261229-184210-11', name: 'n10', when: '2026-12-29 18:42:10' });
    assert.strictEqual(F.get(dir, ids[0]).changes.length, 1);
    fs.writeFileSync(path.join(dir, '20270101-000000.json'), '{}');           // no state beside it
    fs.writeFileSync(path.join(dir, 'other.json'), '{}');
    assert.strictEqual(F.list(dir).length, 11);
    F.remove(dir, ids[0]);
    assert.throws(() => F.get(dir, ids[0]), /gone/);
    for (const bad of ['../x', '', '20261229-184210/..', undefined]) assert.throws(() => F.remove(dir, bad), /no such/);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

test('freezes: the changes come back with it, broken ones do not; the button needs both tools', async () => {
  const mem = { 5: 1 }, c = new Changes();
  await c.apply(5, [9], async () => [mem[5]], async (a, b) => { mem[a] = b[0]; }, 'x');
  const saved = JSON.parse(JSON.stringify(c.save()));
  c.forget(); c.load([...saved, { addr: 1 }, { addr: 2, old: [1, 2], bytes: [1] }, { addr: 2, old: [300], bytes: [1] }]);
  assert.strictEqual(c.rows().length, 1);
  await c.undo(c.rows()[0].id, async (a, b) => { mem[a] = b[0]; });
  assert.strictEqual(mem[5], 1);
  const page = (names) => html({ name: 'X', machine: 'x', caps: capabilities(names.map((name) => ({ name }))), investigate: true, nonce: 'n', cspSource: 's' });
  assert.match(page(['freeze']), /data-cmd="freeze" disabled/);
  assert.doesNotMatch(page(['freeze', 'restore']), /data-cmd="freeze" disabled/);
});
