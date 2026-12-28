// The program's own names for the inspector: from the linker's label file or map to addresses and
// back, and from a function's name to its place in the source. No VS Code in here.
//
// Read, by content: a VICE label file (cc65: -g -Ln build/NAME.lbl, every C name, static ones too), the maps of
// cc65 (only names used by another file), SDCC (no static names) and z88dk. The PC's map has
// addresses relative to where DOS loads the program, the 68000 machines load programs anywhere:
// no names there.
'use strict';
const fs = require('fs');
const path = require('path');

const NOISE = /^(@.*|__.*__|M[0-9A-F]{4}|L[0-9A-F]{4}|i_\d+|l_.*|[sl]__\w*)$/;     // sizes, compiler-made labels

/** { name: address } of a label file or map; null when it is none of the known kinds. */
function parse(text) {
  const names = new Map();
  const add = (n, a) => { if (!NOISE.test(n) && !names.has(n)) names.set(n, parseInt(a, 16)); };
  if (/^al\s+(C:)?[0-9A-F]{4,6}\s+\./im.test(text)) {
    for (const m of text.matchAll(/^al\s+(?:C:)?([0-9A-F]+)\s+\.(\S+)/gim)) add(m[2], m[1]);
  } else if (/^Exports list by name:/m.test(text)) {
    const part = text.split(/^Exports list by name:.*$/m)[1].split(/^(?:Exports list by value|Imports list):/m)[0];
    for (const m of part.matchAll(/(\S+)\s+([0-9A-F]{6})\s+RL[AZ]\b/g)) add(m[1], m[2]);     // labels, no equates
  } else if (/^\w+\s*=\s*\$[0-9A-F]+ ; addr,/m.test(text)) {
    for (const m of text.matchAll(/^(\w+)\s*=\s*\$([0-9A-F]+) ; addr,/gm)) add(m[1], m[2]);
  } else if (/^\s+[0-9A-F]{8}\s+\w+/m.test(text) && /ASxxxx|Area|sdldz80|_CODE/.test(text)) {
    for (const m of text.matchAll(/^\s+([0-9A-F]{8})\s+(_\w+)/gm)) add(m[2], m[1]);
  } else return null;
  return names;
}

/** The label file or map of a program: labels beside the map or the program first (they know more). */
function locate(program, map) {
  const stem = (p) => p.replace(/\.[^./]*$/, '');
  const dir = path.dirname(program), name = path.basename(stem(program));
  const list = [map && `${stem(map)}.lbl`, `${stem(program)}.lbl`, path.join(dir, 'build', `${name}.lbl`), map];
  const found = list.find((f) => f && fs.existsSync(f)) || null;
  // labels left over from an older build (their option was removed): the map is right
  if (found && map && found !== map && fs.existsSync(map) && fs.statSync(map).mtimeMs - fs.statSync(found).mtimeMs > 10000) return map;
  return found;
}

function hex(n) { return `$${n.toString(16).toUpperCase().padStart(4, '0')}`; }

/** A C name without the compiler's underscore. */
function plain(name) { return name.replace(/^_(?=[A-Za-z_])/, ''); }

/**
 * What the user typed as an address: { addr } when it is a name of the program (main, score+2),
 * else { text } as typed, for the kit's own server to read ($hex, decimal, its own labels).
 */
function resolve(names, typed) {
  const t = String(typed).trim();
  const m = /^([A-Za-z_]\w*)\s*(?:\+\s*(\$[0-9A-Fa-f]+|\d+))?$/.exec(t);
  if (m && names) {
    const base = names.has(`_${m[1]}`) ? names.get(`_${m[1]}`) : names.get(m[1]);
    if (base !== undefined) {
      const off = !m[2] ? 0 : m[2][0] === '$' ? parseInt(m[2].slice(1), 16) : parseInt(m[2], 10);
      return { addr: base + off, text: hex(base + off) };
    }
  }
  return { text: t };
}

/** The name an address belongs to: { name, plain, offset, c } - the nearest one below, at most 4 KB away. */
function nearest(names, addr) {
  let best = null, at = -1;
  for (const [n, a] of names || []) {
    // two names at one address: the C one
    if (a <= addr && (a > at || (a === at && n.startsWith('_') && !best.startsWith('_')))) { best = n; at = a; }
  }
  if (best === null || addr - at > 0x0FFF) return null;
  return { name: best, plain: plain(best), offset: addr - at, c: best.startsWith('_') };
}

/** The C names at exactly this address, or null. */
function exact(names, addr) {
  const n = nearest(names, addr);
  return n && n.offset === 0 ? n.plain : null;
}

/** Where a function is defined: { file, line } (line from 0) in the C and assembler files below dirs. */
function findFunction(dirs, name) {
  const n = name.replace(/[^\w]/g, '');
  // starts at the left edge, no ; before the { : a definition, not a prototype or a call
  const c = new RegExp(`^(?!return\\b|else\\b|typedef\\b)[A-Za-z_][\\w\\s*]*\\b${n}\\s*\\([^;{]*(\\{.*)?$`);
  const asm = new RegExp(`^_?${n}:`);
  const seen = new Set();
  const walk = (d, depth) => {
    let es;
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
    for (const e of es.sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) {
        if (depth < 2 && !/^(\.|build$|devkits$|node_modules$)/.test(e.name)) { const r = walk(f, depth + 1); if (r) return r; }
        continue;
      }
      const isC = /\.(c|h)$/i.test(e.name);
      if (seen.has(f) || !(isC || /\.(s|asm)$/i.test(e.name))) continue;
      seen.add(f);
      const line = fs.readFileSync(f, 'latin1').split(/\r?\n/).findIndex((l) => (isC ? c : asm).test(l));
      if (line >= 0) return { file: f, line };
    }
    return null;
  };
  for (const d of dirs) { const r = walk(d, 0); if (r) return r; }
  return null;
}

module.exports = { parse, locate, resolve, nearest, exact, findFunction, hex, plain };
