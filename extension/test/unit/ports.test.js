'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const ports = require('../../src/ports');
const { run } = require('../../src/runner');

const MASTER = path.resolve(__dirname, '../../../kits/tools/portcheck.py');
const FAMILY = path.resolve(__dirname, '../../../..');
const kit = (machine, cmd) => ({ dir: os.tmpdir(), desc: { machine, commands: cmd === undefined ? {} : { ports: cmd } } });

test('reason drops make\'s own error lines', () => {
  assert.strictEqual(ports.reason('ports: tcp 1 (x) is taken by pid 2: y\nmake: *** [Makefile:9: ports] Error 1\n'), 'ports: tcp 1 (x) is taken by pid 2: y');
  assert.strictEqual(ports.reason('make[1]: *** [a] Error 1'), '');
});

test('check: free, taken (with the reason), no check in the kit, no answer', async () => {
  const r = await ports.check([
    { machine: 'a', kit: kit('a', 'true') },
    { machine: 'b', kit: kit('b', 'echo "ports: tcp 6128 (API) is taken by pid 7: emu" >&2; exit 1') },
    { machine: 'c', kit: kit('c') },
    { machine: 'd', kit: kit('d', 'sleep 5') },
  ], run, { timeoutMs: 400 });
  assert.deepStrictEqual(r.map((x) => [x.machine, x.ok]), [['a', true], ['b', false], ['c', true], ['d', false]]);
  assert.match(r[1].text, /6128 \(API\) is taken by pid 7/);
  assert.ok(r[2].none);
  assert.match(r[3].text, /no answer within 0 s|no answer within 1 s/);
});

test('message: a block per machine, without the ports: prefix', () => {
  const m = ports.message([{ machine: 'cpc', text: 'ports: tcp 6128 (API) is taken by pid 7: emu\nports: close it' }], (x) => x.toUpperCase());
  assert.strictEqual(m, 'CPC:\n  tcp 6128 (API) is taken by pid 7: emu\n  close it');
});

// the kits' checker itself, against a port that node holds
function listen() {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => resolve(s)); });
}
const py = (args) => run(`python3 -I ${MASTER} ${args}`, os.tmpdir());

test('portcheck.py: free, taken (names the holder), own holder allowed, refused process, bad arguments', async () => {
  const s = await listen();
  const port = s.address().port;
  try {
    const taken = await py(`tcp:${port}:test`);
    assert.strictEqual(taken.code, 1, taken.output);
    assert.match(taken.output, new RegExp(`tcp ${port} \\(test\\) is taken by pid ${process.pid}`));
    // the holder is this node process: its command line matches an own pattern
    const exe = path.basename(process.argv[0]).replace(/[^\w]/g, '.');
    const own = await py(`--own '${exe}' tcp:${port}:test`);
    assert.strictEqual(own.code, 0, own.output);
  } finally { s.close(); }
  assert.strictEqual((await py(`tcp:${port}:test`)).code, 0);
  const refused = await py(`--refuse 'p[o]rtcheck-test-never' 'nothing' --refuse '${path.basename(process.argv[0]).replace(/[^\w]/g, '.')}' 'the test runner'`);
  assert.strictEqual(refused.code, 1, refused.output);
  assert.match(refused.output, /the test runner runs already, pid \d+/);
  assert.strictEqual((await py('tcp:x:y')).code, 2);
  assert.strictEqual((await py("--refuse '(' 'bad'")).code, 2);
});

test('the kits with make ports carry the same portcheck.py and a ports target', () => {
  const master = fs.readFileSync(MASTER, 'utf8');
  const seen = [];
  for (const d of fs.readdirSync(FAMILY).filter((n) => n.startsWith('development-kit-'))) {
    const k = path.join(FAMILY, d);
    let desc;
    try { desc = JSON.parse(fs.readFileSync(path.join(k, 'retrokit.json'), 'utf8')); } catch { continue; }
    const copy = path.join(k, 'tools', 'portcheck.py');
    if (fs.existsSync(copy)) assert.strictEqual(fs.readFileSync(copy, 'utf8'), master, `${d}: tools/portcheck.py differs from kits/tools/portcheck.py`);
    if (!(desc.commands || {}).ports) continue;
    assert.match(fs.readFileSync(path.join(k, 'Makefile'), 'utf8'), /^ports:/m, `${d}: commands.ports without a ports target`);
    seen.push(desc.machine);
  }
  return seen;
});
