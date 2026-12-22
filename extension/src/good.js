// Shot vs last good: a shot the user kept as good (screenshot and text screen) is the machine's
// reference; every later shot of that machine is compared with it - the text screen line by
// line, the screenshot pixel by pixel - so a screen that changed shows at once. No VS Code in here.
//
// Good shots are kept in DIR/<machine>/ (shot.png, shot.txt, good.json): DIR is the project's
// "good": { "dir": ... } (a folder to commit, so others share them) or .retroworkbench/good.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { lcs } = require('./compare');

// ---- PNG ----------------------------------------------------------------------------------
/**
 * decodePng(buffer) -> { width, height, rgba } for 8-bit grey, RGB, palette, grey+alpha and RGBA
 * images, and palette images of 1, 2 and 4 bits - what the kits write. Throws on anything else.
 */
function decodePng(buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG file');
  let pos = 8, width, height, depth, type, interlace, palette = null, trns = null;
  const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      depth = data[8]; type = data[9]; interlace = data[12];
    } else if (kind === 'PLTE') palette = data;
    else if (kind === 'tRNS') trns = data;
    else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    pos += 12 + len;
  }
  if (!width) throw new Error('PNG without IHDR');
  if (interlace) throw new Error('interlaced PNG');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  if (!channels || (depth !== 8 && !(type === 3 && [1, 2, 4].includes(depth)))) throw new Error(`PNG colour type ${type} with ${depth} bits`);
  if (type === 3 && !palette) throw new Error('palette PNG without PLTE');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = Math.max(1, (channels * depth) >> 3);           // bytes per pixel, for the filters
  const stride = Math.ceil((width * channels * depth) / 8);
  const rows = Buffer.alloc(stride * height);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? row[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      else if (f !== 0) throw new Error(`PNG filter ${f}`);
      row[x] = v & 255;
    }
    prev = row;
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (type === 3) {
        const per = 8 / depth, byte = row[Math.floor(x / per)];
        const i = depth === 8 ? byte : (byte >> (8 - depth * (1 + (x % per)))) & ((1 << depth) - 1);
        rgba[o] = palette[i * 3]; rgba[o + 1] = palette[i * 3 + 1]; rgba[o + 2] = palette[i * 3 + 2];
        rgba[o + 3] = trns && i < trns.length ? trns[i] : 255;
      } else {
        const p = row.subarray(x * channels, (x + 1) * channels);
        if (type === 0 || type === 4) { rgba[o] = rgba[o + 1] = rgba[o + 2] = p[0]; rgba[o + 3] = type === 4 ? p[1] : 255; }
        else { rgba[o] = p[0]; rgba[o + 1] = p[1]; rgba[o + 2] = p[2]; rgba[o + 3] = type === 6 ? p[3] : 255; }
      }
    }
  }
  return { width, height, rgba };
}

// ---- comparing ----------------------------------------------------------------------------
// below this share of differing pixels a picture counts as the same (a blinking cursor caught
// on and off is about 0.1 % of a C64 screen)
const PICTURE_TOLERANCE = 0.5;

/** comparePictures(goodPngBuffer, nowPngBuffer) -> { state: same|close|differs|size|unreadable, percent, text } */
function comparePictures(goodBuf, nowBuf) {
  let a, b;
  try { a = decodePng(goodBuf); b = decodePng(nowBuf); } catch (e) { return { state: 'unreadable', percent: null, text: `picture not compared (${e.message})` }; }
  if (a.width !== b.width || a.height !== b.height)
    return { state: 'size', percent: 100, text: `picture size changed: ${a.width}x${a.height} -> ${b.width}x${b.height}` };
  let diff = 0;
  for (let i = 0; i < a.rgba.length; i += 4)
    if (a.rgba[i] !== b.rgba[i] || a.rgba[i + 1] !== b.rgba[i + 1] || a.rgba[i + 2] !== b.rgba[i + 2]) diff++;
  const percent = (100 * diff) / (a.width * a.height);
  const shown = percent > 0 && percent < 0.1 ? '<0.1' : percent.toFixed(1);
  if (diff === 0) return { state: 'same', percent: 0, text: 'same picture' };
  if (percent < PICTURE_TOLERANCE) return { state: 'close', percent, text: `picture almost the same (${shown} % of the pixels differ)` };
  return { state: 'differs', percent, text: `picture changed: ${shown} % of the pixels differ` };
}

/** The text screen's lines for the comparison: no trailing blanks or empty lines, ignored lines out. */
function textLines(text, ignore) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.replace(/\s+$/, ''));
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  return lines.filter((l) => !ignore.some((r) => r.test(l)));
}

/**
 * compareTexts(goodText, nowText, ignore) -> { state: same|differs|none, gone: [lines], new: [lines], text }
 * gone: lines of the good screen that are not there now; new: lines only the new screen has.
 */
function compareTexts(goodText, nowText, ignore = []) {
  if (goodText == null || nowText == null)
    return { state: 'none', gone: [], new: [], text: goodText == null && nowText == null ? '' : 'text screen not compared (only one of the two has one)' };
  const res = ignore.map((p) => (p instanceof RegExp ? p : new RegExp(p, 'i')));
  const a = textLines(goodText, res), b = textLines(nowText, res);
  const { ma, mb } = lcs(a, b);
  const gone = a.filter((_, i) => !ma[i]), added = b.filter((_, i) => !mb[i]);
  if (!gone.length && !added.length) return { state: 'same', gone, new: added, text: 'same text' };
  const n = Math.max(gone.length, added.length);
  const show = (l) => (l.trim() ? l.trim() : '(empty line)');
  const sample = [...gone.slice(0, 2).map((l) => `- ${show(l)}`), ...added.slice(0, 2).map((l) => `+ ${show(l)}`)];
  return { state: 'differs', gone, new: added, text: `text changed: ${n} line${n === 1 ? '' : 's'}\n${sample.join('\n')}` };
}

/**
 * The verdict for a card: { state: same|differs|none, text }. same: nothing changed (a picture
 * within the tolerance counts); differs: text or picture changed.
 */
function verdict(good, now, ignore = []) {
  if (!good) return { state: 'none', text: 'no good shot yet: Keep as good, once this screen is right' };
  const parts = [];
  let changed = false;
  if (good.png && now.png) {
    const p = comparePictures(good.png, now.png);
    parts.push(p.text);
    if (p.state === 'differs' || p.state === 'size') changed = true;
  }
  const t = compareTexts(good.txt, now.txt, ignore);
  if (t.text) parts.push(t.text);
  if (t.state === 'differs') changed = true;
  if (!parts.length) return { state: 'none', text: 'nothing to compare (no screenshot, no text screen)' };
  return { state: changed ? 'differs' : 'same', text: `vs good of ${good.when}: ${parts.join('; ')}` };
}

// ---- storing ------------------------------------------------------------------------------
/** The machine's good shot: { when, png: Buffer|null, txt: string|null } or null. */
function load(dir, machine) {
  const d = path.join(dir, machine);
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(d, 'good.json'), 'utf8')); } catch { return null; }
  const read = (f, enc) => { try { return fs.readFileSync(path.join(d, f), enc); } catch { return null; } };
  return { when: meta.when || '?', png: read('shot.png'), txt: read('shot.txt', 'utf8') };
}

/** Keeps a shot (files png and txt, either may be null) as the machine's good one. */
function localTime(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function save(dir, machine, { png, txt, when = localTime() }) {
  const d = path.join(dir, machine);
  fs.mkdirSync(d, { recursive: true });
  for (const f of ['shot.png', 'shot.txt']) fs.rmSync(path.join(d, f), { force: true });
  if (png) fs.copyFileSync(png, path.join(d, 'shot.png'));
  if (txt) fs.copyFileSync(txt, path.join(d, 'shot.txt'));
  fs.writeFileSync(path.join(d, 'good.json'), JSON.stringify({ when }, null, 2) + '\n');
  return d;
}

module.exports = { PICTURE_TOLERANCE, decodePng, comparePictures, compareTexts, verdict, load, save };
