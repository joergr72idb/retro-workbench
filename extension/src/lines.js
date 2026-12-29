// The C line of an address, for the inspector: build/NAME.lines, which the kits' tools/clines.py writes at every
// build ("840 ../../core/main.c:7", "8B2 -" where code without a C line begins; addresses as in the label file or
// map, paths as the machine's Makefile names them). No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const { nearest } = require('./symbols');

const NEAR = 10;          // a line without code (a comment, a brace): the next one with code, at most so far below

/** The rows of a .lines file: [{ addr, file, line }] by address; file null = no C line from here on. */
function parse(text) {
  const rows = [];
  for (const m of String(text).matchAll(/^([0-9A-F]+) (?:(.+):(\d+)|-)\r?$/gm)) rows.push({ addr: parseInt(m[1], 16), file: m[2] || null, line: m[3] ? Number(m[3]) : 0 });
  return rows;
}

/** The .lines file of a program, or null: beside its names (label file, map) or the program, not older than the names. */
function locate(program, namesFile) {
  const stem = (p) => path.basename(p).replace(/\.[^.]*$/, '').toLowerCase();
  const dirs = [path.dirname(namesFile), path.join(path.dirname(namesFile), '..'), path.dirname(program), path.join(path.dirname(program), 'build')];
  for (const d of dirs) {
    let f;
    try { f = fs.readdirSync(d).find((x) => /\.lines$/i.test(x) && stem(x) === stem(namesFile)); } catch { continue; }
    if (!f) continue;
    const file = path.join(d, f);
    // left over from an older build (another Makefile since): wrong lines are worse than none
    return fs.statSync(namesFile).mtimeMs - fs.statSync(file).mtimeMs > 10000 ? null : file;
  }
  return null;
}

/** The C line an address belongs to: { file, line } or null (a library, the ROM). names: the program's, at the same place. */
function at(rows, addr, names) {
  let lo = 0, hi = (rows || []).length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].addr <= addr) lo = mid + 1; else hi = mid; }
  const r = lo ? rows[lo - 1] : null;
  if (!r || !r.file) return null;
  // a function that begins after that line is another one, and has no lines itself
  const n = nearest(names, addr);
  if (!n || addr - n.offset > r.addr) return null;
  return { file: r.file, line: r.line };
}

/** "main.c:24" or "core/main.c:24" -> { file, line } or null. */
function typed(text) {
  const m = /^([\w./\\-]*\w\.[ch])\s*:\s*(\d+)$/i.exec(String(text).trim());
  return m ? { file: m[1].replace(/\\/g, '/'), line: Number(m[2]) } : null;
}

/**
 * Where a C line's code begins: { file, line, addrs } or null. A line without code: the next one that has some. A line
 * can be in several places: a small function is built into its callers, a loop's condition is tested in front of the loop
 * and at its end, a compiler prepares something for the line earlier. Each separate piece of it counts: which of them
 * runs every time cannot be told from here.
 */
function find(rows, names, want) {
  const end = `/${want.file.toLowerCase()}`;
  const mine = (rows || []).filter((r) => r.file && `/${r.file.toLowerCase()}`.endsWith(end) && r.line >= want.line && r.line <= want.line + NEAR);
  if (!mine.length) return null;
  const line = Math.min(...mine.map((r) => r.line)), addrs = new Set();
  const func = (r) => (nearest(names, r.addr) || {}).name;
  rows.forEach((r, i) => {
    if (r.line !== line || !mine.includes(r)) return;
    const before = rows[i - 1];                              // the same line goes on: no new piece
    if (before && before.file === r.file && before.line === line && func(before) === func(r)) return;
    addrs.add(r.addr);
  });
  return { file: mine[0].file, line, addrs: [...addrs] };
}

/** The rows at the program's place in the memory. */
const place = (rows, base) => rows.map((r) => ({ ...r, addr: r.addr + base }));

module.exports = { parse, locate, at, typed, find, place };
