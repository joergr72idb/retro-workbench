'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const R = require('../../src/real');

test('where it goes: an M4 address or a full folder path', () => {
  assert.deepStrictEqual(R.parse('m4://192.168.1.50'), { kind: 'm4', host: '192.168.1.50', port: 80, dir: '' });
  assert.deepStrictEqual(R.parse(' m4://cpc.local:8080/games//new/ '), { kind: 'm4', host: 'cpc.local', port: 8080, dir: 'games/new' });
  assert.deepStrictEqual(R.parse('/srv/tnfs/c64'), { kind: 'folder', dir: '/srv/tnfs/c64' });
  for (const bad of ['', 'share/c64', 'm4:192.168.1.50', 'm4://', 'm4://a b', 'm4://x/../y', 'm4://x/a?run=b']) assert.ok(R.parse(bad).error, bad);
});

test('M4: upload in the form of cpcxfer, start, errors', async () => {
  const seen = [];
  let answer = 200;
  const srv = http.createServer((q, a) => {
    const b = []; q.on('data', (d) => b.push(d)); q.on('end', () => { seen.push({ m: q.method, u: q.url, h: q.headers, b: Buffer.concat(b) }); a.writeHead(answer); a.end('ok'); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-m4-'));
  try {
    const t = R.parse(`m4://127.0.0.1:${srv.address().port}/games`), f = path.join(d, 'game.bin');
    const data = Buffer.from([0, 13, 10, 45, 45, 255, 26, 0]);
    fs.writeFileSync(f, data);
    assert.strictEqual(await R.upload(t, f), '/games/GAME.BIN');
    const u = seen[0], mark = /boundary=(.*)$/.exec(u.h['content-type'])[1];
    assert.strictEqual(`${u.m} ${u.u}`, 'POST /upload.html');
    assert.strictEqual(Number(u.h['content-length']), u.b.length);
    const head = `--${mark}\r\nContent-Disposition: form-data; name="upfile"; filename="games/GAME.BIN"\r\nContent-Type: application/octet-stream\r\n\r\n`;
    assert.strictEqual(u.b.subarray(0, head.length).toString(), head);
    assert.deepStrictEqual(u.b.subarray(head.length, head.length + data.length), data);
    assert.strictEqual(u.b.subarray(head.length + data.length).toString(), `\r\n--${mark}--\r\n`);
    await R.start(t, '/games/GAME.BIN');
    assert.strictEqual(seen[1].u, '/config.cgi?run=/games/GAME.BIN');
    answer = 500;
    await assert.rejects(R.upload(t, f), /answered 500/);
    fs.renameSync(f, path.join(d, 'much-too-long.bin'));
    await assert.rejects(R.upload(t, path.join(d, 'much-too-long.bin')), /no CPC file name/);
  } finally { srv.close(); fs.rmSync(d, { recursive: true, force: true }); }
});

test('a folder: replaced in one go, a missing folder is an error', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-real-'));
  try {
    fs.mkdirSync(path.join(d, 'share'));
    fs.writeFileSync(path.join(d, 'game.d64'), 'new');
    fs.writeFileSync(path.join(d, 'share', 'game.d64'), 'old');
    assert.strictEqual(R.copy({ dir: path.join(d, 'share') }, path.join(d, 'game.d64')), path.join(d, 'share', 'game.d64'));
    assert.strictEqual(fs.readFileSync(path.join(d, 'share', 'game.d64'), 'utf8'), 'new');
    assert.deepStrictEqual(fs.readdirSync(path.join(d, 'share')), ['game.d64']);
    assert.throws(() => R.copy({ dir: path.join(d, 'none') }, path.join(d, 'game.d64')), /not there/);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
