'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { run } = require('../../src/runner');
const { McpClient, contentOf, argTemplate } = require('../../src/mcp');

test('run streams output and gives the exit code', async () => {
  let seen = '';
  const r = await run('echo out; echo err >&2; exit 3', __dirname, { log: (s) => { seen += s; } });
  assert.strictEqual(r.code, 3);
  assert.match(seen, /out/); assert.match(seen, /err/);
  assert.strictEqual((await run('pwd', '/')).output.trim(), '/');
});

test('an abort stops the whole process group', async () => {
  const ac = new AbortController();
  const t0 = Date.now();
  const p = run('sleep 30 & sleep 30; wait', __dirname, { signal: ac.signal, graceMs: 500 });  // background jobs ignore SIGINT: the SIGTERM step
  setTimeout(() => ac.abort(), 200);
  const r = await p;
  assert.ok(Date.now() - t0 < 5000);
  assert.notStrictEqual(r.code, 0);
});

const fake = `${JSON.stringify(process.execPath)} ${JSON.stringify(path.join(__dirname, 'fake_mcp.js'))}`;

test('an abort sends SIGINT first, so a trap can clean up', async () => {
  const ac = new AbortController();
  const p = run('trap "echo cleaned; exit 0" INT; sleep 30 & wait', __dirname, { signal: ac.signal, graceMs: 2000 });
  setTimeout(() => ac.abort(), 200);
  const r = await p;
  assert.match(r.output, /cleaned/);
});

test('MCP client: initialize, paged tools/list, call, errors', async () => {
  let log = '';
  const c = new McpClient(fake, __dirname, { log: (s) => { log += s; }, timeoutMs: 5000 });
  const init = await c.start();
  assert.strictEqual(c.serverInfo.name, 'fake');
  assert.ok(init.protocolVersion);
  const tools = await c.listTools();
  assert.deepStrictEqual(tools.map((t) => t.name), ['peek', 'screen']);
  assert.deepStrictEqual(argTemplate(tools[0]), { addr: '', len: 0 });
  const shot = contentOf(await c.callTool('screen'));
  assert.deepStrictEqual(shot, { text: 'READY.', images: [{ mimeType: 'image/png', data: 'iVBO' }], isError: false });
  assert.strictEqual(contentOf(await c.callTool('peek', { addr: 'C000', len: 1 })).isError, true);
  await assert.rejects(c.request('nope', {}), /no such method/);
  assert.match(log, /log tools\/call/);
  c.stop();
  await new Promise((r) => setTimeout(r, 300));
  await assert.rejects(c.callTool('screen'), /not running/);
});

test('MCP client: a server that does not start fails cleanly', async () => {
  const c = new McpClient('exit 7', __dirname, { timeoutMs: 3000 });
  await assert.rejects(c.start(), /ended \(exit 7\)|did not start/);
});
