// The answers of the kits' MCP servers in one form for the inspector: registers, the program counter,
// disassembled lines, bytes. Each server prints in its emulator's own way. No VS Code in here.
'use strict';
const { exact, nearest } = require('./symbols');

/** The JSON object an answer starts with (the CPC adds a hex dump after it), or null. */
function json(text) {
  const t = String(text).trim();
  if (t[0] !== '{') return null;
  for (const s of [t, t.split('\n')[0]]) try { return JSON.parse(s); } catch { /* the next form */ }
  return null;
}

const h = (n, w = 4) => (n >>> 0).toString(16).toUpperCase().padStart(w, '0');

/** The program counter as a number, or null (the PC kit: its linear address). */
function pcOf(text) {
  const o = json(text);
  if (o) {
    const r = o.regs || o;
    const v = r.linear_pc !== undefined ? r.linear_pc : r.pc !== undefined ? r.pc : r.PC;
    if (typeof v === 'number') return v;
    return typeof v === 'string' && /^(\$|0x|&)?[0-9a-f]+$/i.test(v) ? parseInt(v.replace(/^(\$|0x|&)/i, ''), 16) : null;
  }
  const m = /\bpc\s*[= ]\s*\$?([0-9a-f]{4,8})\b/i.exec(text);
  return m ? parseInt(m[1], 16) : null;
}

/** Registers for reading: JSON answers as "name=value" in lines, the others as they are. */
function registers(text) {
  const o = json(text);
  if (!o) return String(text).replace(/\n\(.*\)\s*$/, '');
  const width = (k, v) => (/^e[a-ds][xipl]$/.test(k) || v > 0xFFFF ? 8 : /^([a-ds][xipl]|pc|af|bc|de|hl|ix|iy|[a-d][ef]|[ab]c2|af2|de2|hl2)$/.test(k) || v > 0xFF ? 4 : 2);
  const one = ([k, v]) => `${k}=${typeof v === 'number' ? h(v, width(k, v)) : String(v).replace(/^\$/, '')}`;
  const all = Object.entries(o.regs || o).filter(([k, v]) => k !== 'instruction' && k !== 'stopped' && k !== 'state' && v !== null && typeof v !== 'object').map(one);
  const lines = [];
  for (const x of all) {
    if (lines.length && lines[lines.length - 1].length + x.length < 58) lines[lines.length - 1] += `  ${x}`;
    else lines.push(x);
  }
  if (o.instruction) lines.push(`next: ${String(o.instruction).trim()}`);
  return lines.join('\n');
}

/**
 * The registers a kit's set_register takes, with their values now: [{ name, value }]. The names come from the tool's list
 * (enum; single flags are looked up in P), else from the registers' answer itself.
 */
function settable(text, tool) {
  if (!tool) return [];
  const o = json(text), found = new Map();
  if (o) for (const [k, v] of Object.entries(o.regs || o)) { if (typeof v === 'string' && /^(\$|0x)?[0-9a-f]+$/i.test(v)) found.set(k.toLowerCase(), v.replace(/^(\$|0x)/i, '')); else if (typeof v === 'number') found.set(k.toLowerCase(), h(v)); }
  else for (const m of String(text).matchAll(/\b([a-z][a-z0-9]{0,3})=([0-9a-f]{2,8})\b/gi)) found.set(m[1].toLowerCase(), m[2]);
  const names = (((tool.inputSchema || {}).properties || {}).name || {}).enum;
  if (!names) return [...found].map(([name, v]) => ({ name, value: `$${v}` }));
  if (found.has('eflags')) {                          // the PC: numbers of 32 bits, on a 286 the lower 16 count; pc is the linear address
    const f = parseInt(found.get('eflags'), 16), at = { C: 0, Z: 6, S: 7, I: 9, D: 10, O: 11 };
    const low = (n) => h(parseInt(found.get(`e${n}`) || found.get(n) || '0', 16) & 0xFFFF);
    return names.map((name) => ({ name, value: name in at ? `${f >> at[name] & 1}` : `$${name === 'pc' ? found.get('linear_pc').toUpperCase().padStart(5, '0') : low(name)}` }));
  }
  const flags = o && typeof (o.regs || o).P === 'string' ? (o.regs || o).P : '';
  const sr = found.has('sr') ? parseInt(found.get('sr'), 16) : null, bit = { C: 0, V: 1, Z: 2, N: 3, X: 4 };       // the 68000
  if (sr !== null) return names.map((name) => ({ name, value: name in bit ? `${sr >> bit[name] & 1}` : `$${found.get(name)}` }));
  return names.map((name) => ({ name, value: found.has(name.toLowerCase()) ? `$${found.get(name.toLowerCase())}` : flags.includes(name) ? '1' : '0' }));
}

/** Whether an answer (of wait_for_stop, continue) says the machine stands still. */
function isStopped(text) {
  const o = json(text);
  if (!o) return false;
  if (typeof o.stopped === 'boolean') return o.stopped;
  if (typeof o.state === 'string') return o.state === 'stopped';
  return o.pc !== undefined && !o.timeout && !o.error;
}

/** What a stop's answer says about the watched place ("COLOR00 ($DFF180) is written: ..."), or ''. */
function watchOf(text) {
  const o = json(text);
  // the CPC's emulator: "Watchpoint: write &A000 <- &05 (instruction at &4123)"
  const w = o && /^Watchpoint: (read|write) &([0-9A-F]{4}) .*\(instruction at &([0-9A-F]{4})\)/i.exec(o.reason || '');
  if (w) return `$${w[2].toUpperCase()} is ${w[1] === 'read' ? 'read' : 'written'} by the instruction at $${w[3].toUpperCase()}`;
  return o && typeof o.watch === 'string' ? o.watch : '';
}

/** Disassembled lines: [{ addr, text }]; what is no code line is left out. */
function disassembly(text) {
  const o = json(text);
  if (o && Array.isArray(o.lines)) return o.lines.map((l) => ({ addr: l.addr, text: `${String(l.bytes || '').toUpperCase().match(/../g)?.join(' ').padEnd(12) || ''} ${l.text}` }));
  const rows = [];
  for (const line of String(text).split('\n')) {
    const m = /^[\s>*]*(?:\.C:)?\$?([0-9a-fA-F]{4,8}):?\s+(\S.*?)\s*$/.exec(line);
    if (m) rows.push({ addr: parseInt(m[1], 16), text: m[2] });
  }
  return rows;
}

/** The addresses of the last instructions, oldest first (the Atari XL's list: "255  93 2601: E6 82  INC $82"). */
function history(text) {
  return [...String(text).matchAll(/^(?:\s*\d+\s+\d+\s+([0-9A-F]{4}): |\.C:([0-9a-f]{4})  )/gm)].map((m) => parseInt(m[1] || m[2], 16));
}

/** A line's text with the program's name for the address it uses: "JSR $08A5" -> "... ; rp_print". */
function named(text, names) {
  if (!names) return text;
  for (const m of text.matchAll(/(?:[$&(,>]|\b(?:CALL|JP|JR|DJNZ)\s+(?:\w+,)?|,)([0-9A-Fa-f]{4,8})\b/g)) {
    const n = exact(names, parseInt(m[1], 16));
    if (n && !new RegExp(`\\b_?${n}\\b`).test(text)) return `${text.trimEnd()}   ; ${n}`;
  }
  return text;
}

/** The lines around the program counter (before + after), with labels: [{ addr, text, label, pc }]. */
function listing(rows, pc, names, before = 6, after = 14) {
  let i = pc === null ? -1 : rows.findIndex((r) => r.addr === pc);
  const from = i < 0 ? 0 : Math.max(0, i - before);
  return rows.slice(from, (i < 0 ? 0 : i) + after).map((r) => ({
    addr: r.addr, text: named(r.text, names), label: exact(names, r.addr), pc: r.addr === pc }));
}

/** The first n bytes of a hex dump, or null. */
function bytes(text, n) {
  const got = [];
  for (const line of String(text).split('\n')) {
    const m = /^\s*>?\s*(?:\.?C:)?\$?[0-9a-fA-F]{4,8}:?\s+((?:[0-9a-fA-F]{2}(?:\s+|$))+)/.exec(line);
    if (!m) continue;
    for (const b of m[1].trim().split(/\s+/).slice(0, 16)) if (got.length < n) got.push(parseInt(b, 16));
    if (got.length >= n) break;
  }
  return got.length === n ? got : null;
}

/** A watched value for reading: 1, 2 and 4 bytes as a number, more as bytes and characters. */
function value(b, bigEndian) {
  const hx = b.map((x) => h(x, 2)).join(' ');
  if (b.length === 1 || b.length === 2 || b.length === 4) {
    const n = (bigEndian ? b : [...b].reverse()).reduce((a, x) => a * 256 + x, 0);
    const ch = b.length === 1 && n >= 32 && n < 127 ? `  '${String.fromCharCode(n)}'` : '';
    return { hex: `$${h(n, b.length * 2)}`, dec: `${n}${ch}` };
  }
  return { hex: hx, dec: b.map((x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : '.')).join('') };
}

/** Who wrote a chip's register last, by: { who: 'cpu'|'copper', address, line, count } -> { text, title }. */
function writer(by, names) {
  const near = by.who === 'cpu' && names ? nearest(names, parseInt(by.address.replace('$', ''), 16)) : null;
  const text = by.who === 'copper' ? 'copper' : near ? near.plain : by.address;
  return { text: `${text}, line ${by.line}`, title: `written ${by.count === 1 ? 'once' : `${by.count} times`}, last by the ${by.who === 'copper' ? 'copper list' : 'instruction'} at ${by.address}${near ? ` (${near.plain} + ${near.offset})` : ''}, while the picture was at line ${by.line}` };
}

module.exports = { writer, settable, history, json, pcOf, registers, isStopped, watchOf, disassembly, named, listing, bytes, value };
