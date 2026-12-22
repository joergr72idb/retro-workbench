'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const net = require('net');
const path = require('path');
const web = require('../../src/web');
const kits = require('../../src/kits');
const panel = require('../../src/panel');

const family = path.resolve(__dirname, '../../../..');
const ports = { WEB_PORT: { default: 8000 }, OPEN: { default: null } };

test('fillUrl: the port default goes in, only pages on this computer', () => {
  assert.strictEqual(web.fillUrl('http://127.0.0.1:{WEB_PORT}/', ports), 'http://127.0.0.1:8000/');
  assert.strictEqual(web.fillUrl('http://localhost:64001/x', ports), 'http://localhost:64001/x');
  assert.throws(() => web.fillUrl('http://127.0.0.1:{NOPE}/', ports), /NOPE/);
  assert.throws(() => web.fillUrl('http://127.0.0.1:{OPEN}/', ports), /OPEN/);       // no default
  assert.throws(() => web.fillUrl('https://example.com/', ports), /only http/);
  assert.throws(() => web.fillUrl('http://127.0.0.1.evil.net/', ports), /only http/);
  assert.throws(() => web.fillUrl('javascript:alert(1)', ports), /only http/);
});

test('validate: what plus url or folder, folders inside the kit', () => {
  assert.deepStrictEqual(web.validate({}), []);
  assert.deepStrictEqual(web.validate({ ports, web: [{ what: 'UI', url: 'http://127.0.0.1:{WEB_PORT}/' }, { what: 'SD', folder: 'm4sd' }] }), []);
  assert.deepStrictEqual(web.validate({ web: {} }), ['web is not a list']);
  const p = web.validate({ ports, web: [{ url: 'http://127.0.0.1:1/' }, { what: 'x' }, { what: 'x', url: 'http://127.0.0.1:1/', folder: 'a' },
    { what: 'x', folder: '../up' }, { what: 'x', folder: '/abs' }, { what: 'x', url: 'http://10.0.0.1/' }, 7] });
  assert.match(p[0], /web\[0\] needs "what"/);
  assert.match(p[1], /web\[1\] needs "url" or "folder"/);
  assert.match(p[2], /web\[2\] needs "url" or "folder"/);
  assert.match(p[3], /web\[3\]: folder must be a path inside the kit/);
  assert.match(p[4], /web\[4\]: folder/);
  assert.match(p[5], /web\[5\].*only http/);
  assert.match(p[6], /web\[6\] is not an object/);
  // a wrong web field never stops a kit: build, run and shot do not need it
  assert.ok(!kits.validate({ web: 3 }).some((x) => /web/.test(x)));
});

test('links: urls with port, folders absolute', () => {
  const kit = { dir: '/kits/cpc', desc: { ports, web: [{ what: 'SD', folder: 'm4sd' }, { what: 'UI', url: 'http://127.0.0.1:{WEB_PORT}/' }] } };
  assert.deepStrictEqual(web.links(kit), [
    { i: 0, what: 'SD', folder: path.join('/kits/cpc', 'm4sd') },
    { i: 1, what: 'UI', url: 'http://127.0.0.1:8000/', port: 8000 },
  ]);
  assert.deepStrictEqual(web.links({ dir: '/k', desc: {} }), []);
  assert.deepStrictEqual(web.links({ dir: '/k', desc: { web: [{ what: 'bad', url: 'http://8.8.8.8/' }] } }), []);
  // a wrong entry is left out, the good ones keep their place number
  assert.deepStrictEqual(web.links({ dir: '/k', desc: { ports, web: [{ what: 'bad', folder: '../x' }, { what: 'UI', url: 'http://localhost:{WEB_PORT}/' }] } }),
    [{ i: 1, what: 'UI', url: 'http://localhost:8000/', port: 8000 }]);
  assert.deepStrictEqual(web.links({ dir: '/k', desc: { web: 'x' } }), []);
});

test('probe: true while something listens, false after', async () => {
  const srv = net.createServer((s) => s.end());
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  assert.strictEqual(await web.probe(port), true);
  await new Promise((r) => srv.close(r));
  assert.strictEqual(await web.probe(port), false);
});

test('every kit here: its web links are valid, FujiNet kits link their web UI port', () => {
  for (const d of fs.readdirSync(family).filter((x) => x.startsWith('development-kit-'))) {
    const file = path.join(family, d, 'retrokit.json');
    if (!fs.existsSync(file)) continue;
    const desc = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepStrictEqual(web.validate(desc), [], d);
    const links = web.links({ dir: path.join(family, d), desc });
    for (const w of links.filter((x) => x.url))
      assert.ok(Object.values(desc.ports || {}).some((p) => p.default === w.port), `${d}: ${w.url} is not one of its ports`);
    if (Object.values(desc.ports || {}).some((p) => /FujiNet.*web/i.test(p.what)))
      assert.ok(links.some((w) => /FujiNet web UI/.test(w.what)), `${d} has a FujiNet web port but no link to it`);
  }
});

test('panel: web links are clickable only with a nonce, running or not', () => {
  const shot = { machine: 'cpc', name: 'CPC', state: 'ok', png: '/x.png',
    web: [{ i: 0, what: 'M4 SD card', folder: '/k/m4sd' }, { i: 1, what: 'Test <web>', url: 'http://127.0.0.1:8765/', up: true },
      { i: 2, what: 'FujiNet web UI', url: 'http://127.0.0.1:8000/', up: false }] };
  const on = panel.html([shot], { nonce: 'abc' });
  assert.match(on, /<a href="#" data-machine="cpc" data-web="0"[^>]*>M4 SD card<\/a>/);
  assert.match(on, /Test &lt;web&gt;<\/a> <span class="where">http:\/\/127\.0\.0\.1:8765\/ · running/);
  assert.match(on, /class="web down"/);
  assert.match(on, /starts with Run/);
  assert.match(on, /cmd: 'openWeb'/);
  assert.match(on, /title="open it in your browser"/);
  assert.doesNotMatch(on, /outside/);
  const off = panel.html([shot]);
  assert.doesNotMatch(off, /data-web=/);
  assert.match(off, /M4 SD card <span class="where">\/k\/m4sd/);
});
