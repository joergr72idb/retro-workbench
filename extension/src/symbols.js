// The program's own names for the inspector: from the linker's label file or map to addresses and
// back, and from a function's name to its place in the source. No VS Code in here.
//
// Read, by content: a VICE label file (cc65: -g -Ln build/NAME.lbl; the Atari ST kit writes one with nm: every C
// name, static ones too), the maps of cc65 (only names used by another file), SDCC (no static
// names), z88dk, GNU ld, Open Watcom (static ones with OPTION STATICS) and C68's qld (qcc -ms, names in
// capitals), and the symbol hunks of an Amiga program. The last four and the ST's label file count from where
// the program is loaded: relocate.js finds that place. A C name is kept as _name everywhere.
'use strict';
const fs = require('fs');
const path = require('path');

const NOISE = /^(@.*|__+(edata|end|etext|bss_start)|__.*__|M[0-9A-F]{4}|L[0-9A-F]{4}|i_\d+|l_.*|[sl]__\w*)$/;     // sizes, compiler-made labels

/** { name: address } of a label file or map; null when it is none of the known kinds. */
function parse(text) {
  const names = new Map();
  const add = (n, a) => { if (!NOISE.test(n) && !names.has(n)) names.set(n, parseInt(a, 16)); };
  if (/^al\s+(C:)?[0-9A-F]{4,8}\s+\./im.test(text)) {
    for (const m of text.matchAll(/^al\s+(?:C:)?([0-9A-F]+)\s+\.(\S+)/gim)) add(m[2], m[1]);
  } else if (/^Exports list by name:/m.test(text)) {
    const part = text.split(/^Exports list by name:.*$/m)[1].split(/^(?:Exports list by value|Imports list):/m)[0];
    for (const m of part.matchAll(/(\S+)\s+([0-9A-F]{6})\s+RL[AZ]\b/g)) add(m[1], m[2]);     // labels, no equates
  } else if (/^\w+\s*=\s*\$[0-9A-F]+ ; addr,/m.test(text)) {
    for (const m of text.matchAll(/^(\w+)\s*=\s*\$([0-9A-F]+) ; addr,/gm)) add(m[1], m[2]);
  } else if (/^\s+[0-9A-F]{8}\s+\w+/m.test(text) && /ASxxxx|Area|sdldz80|_CODE/.test(text)) {
    for (const m of text.matchAll(/^\s+([0-9A-F]{8})\s+(_\w+)/gm)) add(m[2], m[1]);
  } else if (/^Linker script and memory map/m.test(text)) {                       // GNU ld: C names as they are
    for (const m of text.split(/^Linker script and memory map/m)[1].matchAll(/^ +0x([0-9a-f]+) {2,}([A-Za-z_]\w*)$/gm)) add(`_${m[2]}`, m[1]);
  } else if (/^Open Watcom Linker|^Module: .*\.obj/m.test(text)) {                // tick_ = a function, _score = data
    names.codeEnd = Infinity;
    for (const m of text.matchAll(/^([0-9a-f]{4}):([0-9a-f]{4})[+*s ]*\s+(\w+)\s*$/gm)) {
      const seg = parseInt(m[1], 16);
      add(/[^_]_$/.test(m[3]) && m[3][0] !== '_' ? `_${m[3].slice(0, -1)}` : m[3], (seg * 16 + parseInt(m[2], 16)).toString(16));
      if (seg) names.codeEnd = Math.min(names.codeEnd, seg * 16);
    }
  } else if (/QL 68000 SROFF Linker/.test(text)) {
    names.fold = true;                                                              // qld writes capitals only
    names.codeEnd = 0;
    for (const m of text.matchAll(/^(\S+)\s+([0-9A-F]{8})\*?\s+(TEXT|DATA|UDATA|BSS)\b/gm)) {
      add(m[1].toLowerCase(), m[2]);
      if (m[3] === 'TEXT') names.codeEnd = Math.max(names.codeEnd, parseInt(m[2], 16) + 2);
    }
  } else return null;
  return names;
}

const HUNK = 0x1000000;       // an Amiga name's place before it is loaded: hunk number * HUNK + offset

/** The parts of an Amiga program (hunk format): { names (or null: stripped), hunks: [{ size, at }] }, at = place in the file. */
function hunks(b) {
  if (b.length < 20 || b.readUInt32BE(0) !== 0x3F3) return null;
  const names = new Map(), list = [];
  let p = 4;
  const next = () => { const v = b.readUInt32BE(p); p += 4; return v; };
  try {
    for (let n = next(); n; n = next()) p += 4 * n;
    next();
    const first = next(), last = next();
    for (let i = first; i <= last; i++) list.push({ size: (next() & 0x3FFFFFFF) * 4, at: null });
    for (let h = 0; p < b.length;) {
      const t = next() & 0x3FFFFFFF;
      if (t === 0x3E9 || t === 0x3EA) { const n = next() * 4; if (list[h]) list[h].at = p; p += n; }          // code, data
      else if (t === 0x3EB) next();                                                                        // BSS
      else if (t === 0x3EC || t === 0x3ED || t === 0x3EE) { for (let n = next(); n; n = next()) p += 4 + 4 * n; }      // relocations
      else if (t === 0x3F0) {                                                                              // symbols
        for (let n = next(); n; n = next()) {
          const s = b.toString('latin1', p, p + 4 * (n & 0xFFFFFF)).replace(/\0+$/, '');
          p += 4 * (n & 0xFFFFFF);
          const at = next();
          if (/^_\w+$/.test(s) && !NOISE.test(s) && !names.has(s)) names.set(s, h * HUNK + at);
        }
      } else if (t === 0x3F1) { const n = next(); p += 4 * n; }                                              // debug
      else if (t === 0x3F2) h++;
      else break;                                                                                          // short relocations, overlays: what was read counts
    }
  } catch { /* cut off: what was read counts */ }
  return { names: names.size ? names : null, hunks: list };
}

/** The label file or map of a program: labels beside the map or the program first (they know more). */
function locate(program, map) {
  const stem = (p) => p.replace(/\.[^./]*$/, '');
  const dir = path.dirname(program), name = path.basename(stem(program));
  // GAME.TOS beside game.lbl, game beside game.MAP: capitals do not count
  const beside = (d, n) => { try { const f = fs.readdirSync(d).find((x) => x.toLowerCase() === n.toLowerCase()); return f ? path.join(d, f) : null; } catch { return null; } };
  const near = (ext) => beside(dir, `${name}.${ext}`) || beside(path.join(dir, 'build'), `${name}.${ext}`);
  const found = (map && beside(path.dirname(map), `${path.basename(stem(map))}.lbl`)) || near('lbl') || (map && fs.existsSync(map) ? map : null) || near('map');
  // labels left over from an older build (their option was removed): the map is right
  if (found && map && found !== map && fs.existsSync(map) && fs.statSync(map).mtimeMs - fs.statSync(found).mtimeMs > 10000) return map;
  return found;
}

function hex(n, sign = '$') { return `${sign}${n.toString(16).toUpperCase().padStart(4, '0')}`; }

/** A C name without the compiler's underscore. */
function plain(name) { return name.replace(/^_(?=[A-Za-z_])/, ''); }

/**
 * What the user typed as an address: { addr } when it is a name of the program (main, score+2),
 * else { text } as typed, for the kit's own server to read ($hex, decimal, its own labels).
 */
function resolve(names, typed, sign = '$') {
  let t = String(typed).trim();
  if (sign !== '$') t = t.replace(/^\$(?=[0-9A-Fa-f]+$)/, sign);         // the PC's server reads 0x only
  const m = /^([A-Za-z_]\w*)\s*(?:\+\s*(\$[0-9A-Fa-f]+|\d+))?$/.exec(t);
  if (m && names) {
    const n = names.fold ? m[1].toLowerCase() : m[1];
    const base = names.has(`_${n}`) ? names.get(`_${n}`) : names.get(n);
    if (base !== undefined) {
      const off = !m[2] ? 0 : m[2][0] === '$' ? parseInt(m[2].slice(1), 16) : parseInt(m[2], 10);
      return { addr: base + off, text: hex(base + off, sign) };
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
function findFunction(dirs, name, fold) {
  const n = name.replace(/[^\w]/g, '');
  // starts at the left edge, no ; before the { : a definition, not a prototype or a call
  const c = new RegExp(`^(?!return\\b|else\\b|typedef\\b)[A-Za-z_][\\w\\s*]*\\b${n}\\s*\\([^;{]*(\\{.*)?$`, fold ? 'i' : '');
  const asm = new RegExp(`^_?${n}:`, fold ? 'i' : '');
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

module.exports = { HUNK, hunks, parse, locate, resolve, nearest, exact, findFunction, hex, plain };
