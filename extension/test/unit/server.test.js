'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { parse, Server } = require('../../src/server');
const { probe } = require('../../src/web');
const { readProject } = require('../../src/project');

const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const settings = (port, extra = {}) => ({ command: `python3 -I -m http.server ${port} --bind 127.0.0.1`, dir: os.tmpdir(), port, name: 'S', verify: true, readyMs: 8000, ...extra });

test('server field: defaults, wrong values named, read from the project file', () => {
  const r = parse({ command: 'make serve', port: 6540 }, '/p');
  assert.deepStrictEqual(r, { server: { command: 'make serve', port: 6540, dir: '/p', name: 'Server', verify: true, readyMs: 10000 }, problems: [] });
  assert.deepStrictEqual(parse(undefined, '/p'), { server: null, problems: [] });
  assert.strictEqual(parse({ command: '', port: '6540', verify: 1 }, '/p').problems.length, 3);
  assert.strictEqual(parse([], '/p').problems.length, 1);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-server-'));
  try {
    fs.writeFileSync(path.join(d, 'retroworkbench.json'), JSON.stringify({ machines: {}, server: { command: 'x', port: 70000 } }));
    const p = readProject(d);
    assert.strictEqual(p.server, null);
    assert.match(p.problems.join(), /server\.port/);
  } finally { fs.rmSync(d, { recursive: true }); }
});

test('server: starts, ready when the port answers, logs, stops with its children', async () => {
  const port = await freePort();
  let log = ''; const states = [];
  const s = new Server(settings(port, { command: `echo hello; python3 -I -m http.server ${port} --bind 127.0.0.1; true` }), { log: (t) => { log += t; } });
  s.onChange = () => states.push(s.state);
  const [a, b] = await Promise.all([s.start(), s.start()]);   // two starts at once: one process
  assert.ok(a && b && s.own);
  assert.strictEqual((log.match(/hello\n/g) || []).length, 1);
  assert.strictEqual(await s.stop(), true);
  assert.strictEqual(await probe(port), false, 'the port is free again');
  assert.deepStrictEqual(states, ['starting', 'running', 'stopping', 'stopped']);
  assert.strictEqual(await s.stop(), false);
});

test('server: one started elsewhere is used, not stopped', async () => {
  const other = net.createServer((c) => c.end());
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  const s = new Server(settings(other.address().port, { command: 'exit 9' }));
  assert.strictEqual(await s.start(), true);
  assert.strictEqual(s.state, 'elsewhere');
  assert.strictEqual(await s.stop(), false);
  assert.strictEqual(await probe(other.address().port), true);
  await new Promise((r) => other.close(r));
  await s.look();
  assert.strictEqual(s.state, 'stopped');
});

test('server: fails to start, never answers, ends by itself', async () => {
  const port = await freePort();
  const bad = new Server(settings(port, { command: 'exit 3' }));
  assert.strictEqual(await bad.start(), false);
  assert.match(bad.detail, /exit 3/);
  const mute = new Server(settings(port, { command: 'sleep 30', readyMs: 300 }));
  assert.strictEqual(await mute.start(), false);
  assert.match(mute.detail, /did not answer/);
  assert.ok(!mute.own && mute.state === 'failed');
  let code = null;
  const short = new Server(settings(port, { command: `timeout 2 python3 -I -m http.server ${port} --bind 127.0.0.1` }), { onExit: (c) => { code = c; } });
  assert.strictEqual(await short.start(), true);
  await short.ended;
  assert.strictEqual(code, 124);
  assert.strictEqual(short.state, 'failed');
});
