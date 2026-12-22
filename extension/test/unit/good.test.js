'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const good = require('../../src/good');
const { readProject } = require('../../src/project');
const { html } = require('../../src/panel');

// ---- a small PNG writer: rows of raw bytes, one filter type for all rows ----------------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (const b of buf) { c = (crc ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(kind, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(kind, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
// rows: array of Buffers (unfiltered bytes); filter applied here like an encoder would
function png({ width, height, depth = 8, type, rows, filter = 0, palette }) {
  const bpp = Math.max(1, ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type] * depth) >> 3);
  const out = [];
  let prev = Buffer.alloc(rows[0].length);
  for (const row of rows) {
    const f = Buffer.alloc(row.length);
    for (let x = 0; x < row.length; x++) {
      const a = x >= bpp ? row[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let p = 0;
      if (filter === 1) p = a; else if (filter === 2) p = b; else if (filter === 3) p = (a + b) >> 1;
      else if (filter === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      f[x] = (row[x] - p) & 255;
    }
    out.push(Buffer.from([filter]), f);
    prev = row;
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = depth; ihdr[9] = type;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr),
    ...(palette ? [chunk('PLTE', Buffer.from(palette))] : []), chunk('IDAT', zlib.deflateSync(Buffer.concat(out))), chunk('IEND', Buffer.alloc(0))]);
}
// an RGB picture W x H from a function (x, y) -> [r, g, b]
function rgb(w, h, fn, filter = 0) {
  const rows = [];
  for (let y = 0; y < h; y++) { const r = Buffer.alloc(w * 3); for (let x = 0; x < w; x++) r.set(fn(x, y), x * 3); rows.push(r); }
  return png({ width: w, height: h, type: 2, rows, filter });
}
const pattern = (x, y) => [(x * 7) & 255, (y * 13) & 255, (x ^ y) & 255];

test('decodePng: RGB with each filter type gives the same pixels', () => {
  const ref = good.decodePng(rgb(9, 5, pattern, 0));
  for (const f of [1, 2, 3, 4]) assert.deepStrictEqual(good.decodePng(rgb(9, 5, pattern, f)).rgba, ref.rgba, `filter ${f}`);
  assert.deepStrictEqual([...ref.rgba.slice(4 * (2 * 9 + 3), 4 * (2 * 9 + 3) + 4)], [21, 26, 1, 255]);
});

test('decodePng: palette images of 8 and 2 bits, grey', () => {
  const pal = [0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255];
  const p8 = good.decodePng(png({ width: 3, height: 1, type: 3, palette: pal, rows: [Buffer.from([1, 2, 3])] }));
  assert.deepStrictEqual([...p8.rgba], [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  // 2 bits: pixels 3,2,1,0 in one byte = 0b11100100
  const p2 = good.decodePng(png({ width: 4, height: 1, depth: 2, type: 3, palette: pal, rows: [Buffer.from([0b11100100])] }));
  assert.deepStrictEqual([...p2.rgba].filter((_, i) => i % 4 === 0), [0, 0, 255, 0]);
  assert.deepStrictEqual([...p2.rgba].filter((_, i) => i % 4 === 2), [255, 0, 0, 0]);
  const g = good.decodePng(png({ width: 2, height: 1, type: 0, rows: [Buffer.from([7, 200])] }));
  assert.deepStrictEqual([...g.rgba], [7, 7, 7, 255, 200, 200, 200, 255]);
  assert.throws(() => good.decodePng(Buffer.from('not a png')), /not a PNG/);
});

test('decodePng reads every kit\'s last shot next to the workbench', () => {
  const family = path.resolve(__dirname, '../../../..');
  let n = 0;
  for (const d of fs.readdirSync(family).filter((x) => x.startsWith('development-kit-'))) {
    const f = path.join(family, d, 'build', 'shot.png');
    if (!fs.existsSync(f)) continue;
    const p = good.decodePng(fs.readFileSync(f));
    assert.ok(p.width > 100 && p.height > 100, d);
    n++;
  }
  return n;
});

test('comparePictures: same, close (a cursor), changed, other size, unreadable', () => {
  const a = rgb(100, 50, pattern);
  assert.strictEqual(good.comparePictures(a, a).state, 'same');
  const cursor = rgb(100, 50, (x, y) => (x < 2 && y < 2 ? [9, 9, 9] : pattern(x, y)));   // 4 of 5000 pixels
  assert.strictEqual(good.comparePictures(a, cursor).state, 'close');
  const half = rgb(100, 50, (x, y) => (y < 25 ? [0, 0, 0] : pattern(x, y)));
  const h = good.comparePictures(a, half);
  assert.strictEqual(h.state, 'differs');
  assert.match(h.text, /50\.0 % of the pixels differ|4\d\.\d % of the pixels differ/);
  assert.strictEqual(good.comparePictures(a, rgb(50, 50, pattern)).state, 'size');
  assert.strictEqual(good.comparePictures(a, Buffer.from('x')).state, 'unreadable');
});

test('compareTexts: same despite trailing blanks, changed lines, ignored lines', () => {
  assert.strictEqual(good.compareTexts('HELLO  \nREADY.\n\n', 'HELLO\nREADY.').state, 'same');
  const d = good.compareTexts('HELLO\nSCORE 10\nREADY.', 'HELLO\nSCORE 20\nREADY.');
  assert.strictEqual(d.state, 'differs');
  assert.deepStrictEqual([d.gone, d.new], [['SCORE 10'], ['SCORE 20']]);
  assert.match(d.text, /text changed: 1 line\n- SCORE 10\n\+ SCORE 20/);
  assert.strictEqual(good.compareTexts('TIME 12:00\nHI', 'TIME 12:01\nHI', ['^TIME ']).state, 'same');
  assert.strictEqual(good.compareTexts(null, 'x').state, 'none');
});

test('verdict, save and load: no good shot yet, same, changed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-g-'));
  const shot = path.join(dir, 'now'); fs.mkdirSync(shot);
  fs.writeFileSync(path.join(shot, 'shot.png'), rgb(40, 30, pattern));
  fs.writeFileSync(path.join(shot, 'shot.txt'), 'HELLO FROM THE C64!\n');
  const now = { png: fs.readFileSync(path.join(shot, 'shot.png')), txt: 'HELLO FROM THE C64!\n' };
  assert.strictEqual(good.verdict(good.load(path.join(dir, 'good'), 'c64'), now).state, 'none');
  good.save(path.join(dir, 'good'), 'c64', { png: path.join(shot, 'shot.png'), txt: path.join(shot, 'shot.txt'), when: '2026-12-22 12:00' });
  const g = good.load(path.join(dir, 'good'), 'c64');
  assert.strictEqual(g.when, '2026-12-22 12:00');
  const same = good.verdict(g, now);
  assert.deepStrictEqual([same.state, same.text], ['same', 'vs good of 2026-12-22 12:00: same picture; same text']);
  const changed = good.verdict(g, { png: rgb(40, 30, () => [0, 0, 0]), txt: 'HELLO FROM THE C64!\n?SYNTAX ERROR\n' });
  assert.strictEqual(changed.state, 'differs');
  assert.match(changed.text, /picture changed: .*; text changed: 1 line\n\+ \?SYNTAX ERROR/);
  // a machine without a text screen (the Amiga writes none): the picture alone
  good.save(path.join(dir, 'good'), 'amiga', { png: path.join(shot, 'shot.png'), txt: null });
  assert.strictEqual(good.verdict(good.load(path.join(dir, 'good'), 'amiga'), { png: now.png, txt: null }).state, 'same');
});

test('project file: good.dir and good.ignore, with problems for wrong values', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-gp-'));
  const write = (d) => { fs.writeFileSync(path.join(root, 'retroworkbench.json'), JSON.stringify({ machines: { c64: { program: 'a.prg' } }, ...d })); return readProject(root); };
  assert.deepStrictEqual(write({}).good, { dir: null, ignore: [] });
  assert.deepStrictEqual(write({ good: { dir: 'test/good', ignore: ['^TIME '] } }).good, { dir: path.join(root, 'test/good'), ignore: ['^TIME '] });
  assert.match(write({ good: 'x' }).problems.join(), /good must be an object/);
  assert.match(write({ good: { ignore: ['('] } }).problems.join(), /no regular expression/);
});

test('panel: the good line, the good shot when it changed, a Keep button only with a nonce', () => {
  const shots = [{ machine: 'c64', name: 'C64', state: 'ok', png: '/s/c64/shot.png', txt: 'HI', good: { state: 'differs', text: 'vs good: text changed', png: '/g/c64/shot.png' } }];
  const plain = html(shots, { imageUri: (p) => `uri:${p}` });
  assert.match(plain, /class="good differs">vs good: text changed/);
  assert.match(plain, /src="uri:\/g\/c64\/shot.png"/);
  assert.doesNotMatch(plain, /<script|<button/);
  const live = html(shots, { nonce: 'abc' });
  assert.match(live, /<button data-keep="c64"/);
  assert.match(live, /script-src 'nonce-abc'/);
  assert.match(live, /<script nonce="abc">/);
});
