// How much memory a built program needs, against the kit's limits (retrokit.json "memory").
// No VS Code in here.
//
//   "memory": {
//     "read": "cc65-map",                       how to find the program's size (READERS below)
//     "areas": [                                what it must fit into
//       { "name": "RAM", "start": "0x2000", "end": "0xBC20", "note": "..." },   an address range
//       { "name": "code", "size": 65536, "note": "..." }                         or a size
//       { "name": "cartridge", "at": "0x6000", "sections": [".text", ".data"], "size": 8192 }   ld-map: what these
//                                               sections need together; at: only for programs whose .text begins there
//     ]
//   }
//
// The 8-bit kits and the PC read the linker's map (it knows BSS and stack, the file does not); the
// 16-bit kits read the executable's header, which carries the same numbers (text, data, BSS).
'use strict';
const fs = require('fs');
const path = require('path');

const WARN = 0.9;      // above 90 %: a warning; above 100 %: an error

function num(v) {
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  if (/^(0x|\$|&)[0-9a-f]+$/i.test(s)) return parseInt(s.replace(/^(0x|\$|&)/i, ''), 16);
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  return NaN;
}

// ---- readers: text or bytes -> { end } (first address after the program, stack included) or
// ---- { sizes: { area: bytes } }, { sections: { name: { start, size } } } or { total: bytes }

/** cc65 (ld65 -m): the highest segment end, plus the C stack (__STACKSIZE__) above it. */
function cc65Map(text) {
  let end = 0, inSegs = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^Segment list:/.test(line)) { inSegs = true; continue; }
    if (inSegs && /^(Exports list|Imports list)/.test(line)) break;
    const m = inSegs && /^(\w+)\s+([0-9A-F]{6})\s+([0-9A-F]{6})\s+([0-9A-F]{6})/.exec(line);
    if (m && parseInt(m[4], 16) > 0) end = Math.max(end, parseInt(m[3], 16) + 1);
  }
  if (!end) throw new Error('no segment list in the cc65 map');
  const st = /__STACKSIZE__\s+([0-9A-F]{6})/.exec(text);
  return { end: end + (st ? parseInt(st[1], 16) : 0), stack: st ? parseInt(st[1], 16) : 0 };
}

/** The program's segments in a cc65 map that take memory: [{ name, start, end }], end included, by address. Headers of the file (LOADADDR, ...) are not loaded; the C64's EXEHDR is: its BASIC line at $0801. */
function cc65Segments(text) {
  const list = [], from = text.search(/^Segment list:/m), to = text.search(/^(Exports list|Imports list)/m);
  if (from < 0) return list;
  for (const m of text.slice(from, to < 0 ? undefined : to).matchAll(/^(\w+)\s+([0-9A-F]{6})\s+([0-9A-F]{6})\s+([0-9A-F]{6})/gm))
    if (parseInt(m[4], 16) > 0 && (!/^(LOADADDR|AUTOSTRT)$|(HDR|TRL)$/.test(m[1]) || (m[1] === 'EXEHDR' && parseInt(m[2], 16) === 0x801))) list.push({ name: m[1], start: parseInt(m[2], 16), end: parseInt(m[3], 16) });
  return list.sort((a, b) => a.start - b.start);
}

/** The same for SDCC's map (sdldz80): its areas with a size; the stack too, which the C start-up of the CPC kit puts behind the data. */
function sdccSegments(text) {
  const sym = {};
  for (const m of text.matchAll(/^\s*([0-9A-F]{8})\s+([sl]__\w+)/gm)) sym[m[2]] = parseInt(m[1], 16);
  return Object.keys(sym).filter((k) => /^l__/.test(k) && sym[k] > 0 && sym[`s${k.slice(1)}`] && !/^l__HEADER/.test(k))
    .map((k) => ({ name: k.slice(3), start: sym[`s${k.slice(1)}`], end: sym[`s${k.slice(1)}`] + sym[k] - 1 })).sort((a, b) => a.start - b.start);
}

/** The same for z88dk's map: one stretch from the code's start to __BSS_END_tail. */
function z88dkSegments(text) {
  const start = /^(?:CRT_ORG_CODE|__crt_org_code|__CODE_head)\s*=\s*\$([0-9A-F]+)/m.exec(text), end = /^__BSS_END_tail\s*=\s*\$([0-9A-F]+)/m.exec(text);
  return start && end && parseInt(end[1], 16) > parseInt(start[1], 16) ? [{ name: 'program', start: parseInt(start[1], 16), end: parseInt(end[1], 16) - 1 }] : [];
}

/** GNU ld's map: the sections of the program itself, { name: { start, size } }; the lines of the single files are further in. */
function ldSections(text) {
  const out = {}, from = text.search(/^Linker script and memory map/m);
  for (const m of (from < 0 ? text : text.slice(from)).matchAll(/^(\.(?:text|data|bss))\s+0x([0-9a-f]+)\s+0x([0-9a-f]+)/gm)) out[m[1]] = { start: parseInt(m[2], 16), size: parseInt(m[3], 16) };
  return out;
}

function ldMap(text) {
  const sections = ldSections(text);
  if (!sections['.text']) throw new Error("no .text in the linker's map");
  return { sections };
}

/** The same for GNU ld's map. */
const ldSegments = (text) => Object.entries(ldSections(text)).filter(([, s]) => s.size > 0).map(([name, s]) => ({ name, start: s.start, end: s.start + s.size - 1 })).sort((a, b) => a.start - b.start);

/** The segments by the kit's memory description (retrokit.json "memory"); [] for the machines without fixed places. */
const SEGMENTS = { 'cc65-map': cc65Segments, 'sdcc-map': sdccSegments, 'z88dk-map': z88dkSegments, 'ld-map': ldSegments };
function segments(mem, text) {
  const list = Object.hasOwn(SEGMENTS, mem.read) ? SEGMENTS[mem.read](text) : [], start = num(((mem.areas || [])[0] || {}).start);
  // the CPC kit's start-up code has its jump at the first address (.org &4000), SDCC's map does not name it
  if (mem.read === 'sdcc-map' && list.length && list[0].start > start && list[0].start - start <= 16) list.unshift({ name: 'start', start, end: list[0].start - 1 });
  return list;
}

/** SDCC (sdldz80 .map): the stack's end (s__STACK + l__STACK), else the highest area end. */
function sdccMap(text) {
  const sym = {};
  for (const m of text.matchAll(/^\s*([0-9A-F]{8})\s+([sl]__\w+)/gm)) sym[m[2]] = parseInt(m[1], 16);
  if (sym.s__STACK !== undefined && sym.l__STACK !== undefined) return { end: sym.s__STACK + sym.l__STACK, stack: sym.l__STACK };
  let end = 0;
  for (const [k, v] of Object.entries(sym))
    if (k.startsWith('s__') && sym[`l__${k.slice(3)}`]) end = Math.max(end, v + sym[`l__${k.slice(3)}`]);
  if (!end) throw new Error('no areas in the SDCC map');
  return { end, stack: 0 };
}

/** z88dk (-m): __BSS_END_tail, the end of everything it places (the stack stays where BASIC put it). */
function z88dkMap(text) {
  const m = /^__BSS_END_tail\s*=\s*\$([0-9A-F]+)/m.exec(text);
  if (m) return { end: parseInt(m[1], 16), stack: 0 };
  let end = 0;
  for (const x of text.matchAll(/^__(\w+)_END_tail\s*=\s*\$([0-9A-F]+)\s*;[^\n]*,\s*,\s*$/gm)) end = Math.max(end, parseInt(x[2], 16));
  if (!end) throw new Error('no __BSS_END_tail in the z88dk map');
  return { end, stack: 0 };
}

/** Open Watcom (wlink option map): code = the CODE class segments, data = DGROUP (data, BSS, stack). */
function watcomMap(text) {
  let code = 0;
  for (const m of text.matchAll(/^(\w+)\s+CODE\s+\S+\s+[0-9a-f]{4}:[0-9a-f]{4}\s+([0-9a-f]{8})\s*$/gim)) code += parseInt(m[2], 16);
  const g = /^DGROUP\s+[0-9a-f]{4}:[0-9a-f]{4}\s+([0-9a-f]{8})\s*$/im.exec(text);
  if (!code && !g) throw new Error('no segments in the Watcom map');
  return { sizes: { code, data: g ? parseInt(g[1], 16) : 0 } };
}

/** TOS (.TOS/.PRG): header $601A, then text, data, BSS lengths (big-endian longs). */
function tosHeader(buf) {
  if (buf.length < 28 || buf.readUInt16BE(0) !== 0x601a) throw new Error('no TOS program header ($601A)');
  const text = buf.readUInt32BE(2), data = buf.readUInt32BE(6), bss = buf.readUInt32BE(10);
  return { total: text + data + bss, parts: { text, data, bss } };
}

/** AmigaDOS hunk executable: HUNK_HEADER ($3F3) lists every hunk's size in longwords, BSS too. */
function hunkHeader(buf) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x3f3) throw new Error('no AmigaDOS hunk header ($3F3)');
  let o = 4;
  while (buf.readUInt32BE(o) !== 0) o += 4 + buf.readUInt32BE(o) * 4;   // resident library names
  o += 4;
  const count = buf.readUInt32BE(o), first = buf.readUInt32BE(o + 4), last = buf.readUInt32BE(o + 8);
  o += 12;
  let total = 0;
  for (let i = first; i <= last && i - first < count; i++) {
    const v = buf.readUInt32BE(o);
    o += 4;
    if (((v >>> 30) & 3) === 3) o += 4;                 // memory type in an extra long
    total += (v & 0x3fffffff) * 4;
  }
  return { total, parts: { hunks: last - first + 1 } };
}

/** C68/xtc68 QDOS program: an 'XTcc' trailer with the dataspace; the job needs code + dataspace. */
function qdosXtcc(buf) {
  if (buf.length < 8 || buf.toString('latin1', buf.length - 8, buf.length - 4) !== 'XTcc') throw new Error("no 'XTcc' trailer (C68 dataspace)");
  const dataspace = buf.readUInt32BE(buf.length - 4);
  return { total: buf.length - 8 + dataspace, parts: { code: buf.length - 8, dataspace } };
}

const READERS = {
  'cc65-map': { map: true, read: cc65Map },
  'sdcc-map': { map: true, read: sdccMap },
  'z88dk-map': { map: true, read: z88dkMap },
  'watcom-map': { map: true, read: watcomMap },
  'ld-map': { map: true, read: ldMap },
  'tos-header': { map: false, read: tosHeader },
  'hunk-header': { map: false, read: hunkHeader },
  'qdos-xtcc': { map: false, read: qdosXtcc },
};

/** Problems in a kit's memory description (empty = usable). */
function validate(mem) {
  if (!mem) return [];
  const p = [];
  if (!READERS[mem.read]) p.push(`memory.read "${mem.read}" is unknown (${Object.keys(READERS).join(', ')})`);
  if (!Array.isArray(mem.areas) || !mem.areas.length) p.push('memory.areas is empty');
  for (const a of mem.areas || []) {
    const range = a.end !== undefined;
    if (range && !(num(a.end) > num(a.start ?? 0))) p.push(`memory area ${a.name}: end must be above start`);
    if (!range && !(num(a.size) > 0)) p.push(`memory area ${a.name}: needs start/end or size`);
    if (mem.read === 'ld-map' && !(Array.isArray(a.sections) && a.sections.length)) p.push(`memory area ${a.name}: needs the sections it counts`);
  }
  return p;
}

/** All *.map files below dir (depth 3). */
function mapsUnder(dir, depth = 3) {
  const out = [];
  const walk = (d, n) => {
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (e.isFile() && e.name.toLowerCase().endsWith('.map')) out.push(path.join(d, e.name));
      else if (e.isDirectory() && n < depth && !e.name.startsWith('.') && e.name !== 'node_modules') walk(path.join(d, e.name), n + 1);
    }
  };
  walk(dir, 0);
  return out;
}

/**
 * Where to read a program's size: the project's "map" when it names one, the program with .map
 * when that exists, else the only map below the machine's folder. Header readers read the program.
 * Returns { file } or { missing: 'why' }.
 */
function locate(mem, { program, dir, map }) {
  const r = READERS[mem.read];
  if (!r.map) return fs.existsSync(program) ? { file: program } : { missing: `${path.basename(program)} is not built yet` };
  if (map) return fs.existsSync(map) ? { file: map } : { missing: `the map ${map} does not exist` };
  const beside = program.replace(/\.[^./]*$/, '') + '.map';
  if (fs.existsSync(beside)) return { file: beside };
  const found = mapsUnder(dir);
  if (found.length === 1) return { file: found[0] };
  return { missing: found.length ? `${found.length} maps below ${dir}: name one with "map" in retroworkbench.json`
    : 'no linker map: let the linker write one (cc65 -m, SDCC and z88dk -m, wlink option map) or name it with "map"' };
}

function fmtAddr(n) { return '$' + n.toString(16).toUpperCase().padStart(4, '0'); }
function fmtKB(n) { return `${(n / 1024).toFixed(1)} KB`; }

/**
 * The program's use of each area: [{ area, used, avail, ratio, level, text, note }], level =
 * 'ok' | 'warning' | 'error'. Throws when the file cannot be read.
 */
function check(mem, file) {
  const r = READERS[mem.read];
  const data = r.map ? fs.readFileSync(file, 'utf8') : fs.readFileSync(file);
  const got = r.read(data);
  const areas = got.sections ? mem.areas.filter((a) => a.at === undefined || num(a.at) === got.sections['.text'].start) : mem.areas;
  if (!areas.some((a) => a.at !== undefined) && mem.areas.some((a) => a.at !== undefined)) throw new Error(`the program begins at ${fmtAddr(got.sections['.text'].start)}: the kit names no limit for that place`);
  return areas.map((a) => {
    let used, avail, text;
    if (a.end !== undefined) {
      const start = num(a.start ?? 0), end = num(a.end);
      if (got.end === undefined) throw new Error(`${mem.read} gives no end address for area ${a.name}`);
      used = got.end - start; avail = end - start;
      text = `ends at ${fmtAddr(got.end)}${got.stack ? ` (with ${fmtKB(got.stack)} stack)` : ''}, limit ${fmtAddr(end)}: ${fmtKB(used)} of ${fmtKB(avail)}`;
    } else {
      used = got.sections ? a.sections.reduce((n, s) => n + (got.sections[s] || { size: 0 }).size, 0) : got.sizes ? got.sizes[a.name] : got.total;
      if (used === undefined) throw new Error(`${mem.read} gives no size for area ${a.name}`);
      avail = num(a.size);
      text = `${fmtKB(used)} of ${fmtKB(avail)}`;
    }
    const ratio = used / avail;
    const level = ratio > 1 ? 'error' : ratio > WARN ? 'warning' : 'ok';
    return { area: a.name, used, avail, ratio, level, text: `${a.name}: ${text} (${Math.round(ratio * 100)} %)`, note: a.note || '' };
  });
}

/**
 * The size overview, one row per machine and area: builds = [{ machine, name, ok, size, warnings,
 * errors, memory }] (size: the program file's bytes; memory: { results } | { missing } | { error } |
 * undefined). Rows: { machine, name, program, area, used, free, percent, level, warnings, note }, all text
 * but level = ok | warning | error | none (built, not checked).
 */
function overview(builds) {
  const rows = [];
  for (const b of builds) {
    const base = { machine: b.machine, name: b.name, program: b.size === undefined ? '-' : fmtKB(b.size),
      warnings: b.errors ? `${b.errors} errors, ${b.warnings || 0} warnings` : String(b.warnings || 0) };
    const none = { area: '-', used: '-', free: '-', percent: '-' };
    const m = b.memory;
    if (m && m.results && m.results.length) {
      for (const x of m.results) rows.push({ ...base, area: x.area, used: `${fmtKB(x.used)} of ${fmtKB(x.avail)}`,
        free: x.used > x.avail ? `${fmtKB(x.used - x.avail)} too much` : fmtKB(x.avail - x.used),
        percent: `${Math.round(x.ratio * 100)} %`, level: x.level, note: b.ok || x.level === 'error' ? x.text : `build failed; ${x.text}` });
    } else if (!b.ok) rows.push({ ...base, ...none, level: 'error', note: 'build failed' });
    else rows.push({ ...base, ...none, level: 'none', note: `not checked: ${(m && (m.missing || m.error)) || 'the kit names no memory limits'}` });
  }
  return rows;
}

const COLUMNS = [['name', 'Machine'], ['program', 'File'], ['area', 'Area'], ['used', 'Used'], ['free', 'Free'], ['percent', 'Full'], ['warnings', 'Warnings']];

/** The overview as aligned text lines, for the output channel. */
function overviewText(rows) {
  const w = COLUMNS.map(([k, title]) => Math.max(title.length, ...rows.map((r) => r[k].length)));
  const line = (cells) => cells.map((c, i) => c.padEnd(w[i])).join('  ');
  return [line(COLUMNS.map((c) => c[1])), ...rows.map((r) => {
    const mark = { error: '  <- ' + (r.area === '-' ? r.note : 'does not fit'), warning: '  <- nearly full', none: `  (${r.note})` }[r.level] || '';
    return (line(COLUMNS.map(([k]) => r[k])) + mark).trimEnd();
  })].map((l) => l.trimEnd());
}

module.exports = { overview, overviewText, COLUMNS, WARN, READERS, num, validate, locate, check, mapsUnder, cc65Map, cc65Segments, segments, sdccMap, z88dkMap, watcomMap, ldMap, ldSegments, tosHeader, hunkHeader, qdosXtcc };
