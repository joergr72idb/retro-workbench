// Compiler and assembler messages from a build's output, for the Problems view. No VS Code in here.
//
// The extension runs make in its own process (runner.js), so VS Code's problemMatchers (which only
// watch tasks) never see the output: the workbench reads it here. Formats, from real output:
//   GCC (m68k-atari-mintelf), SDCC's preprocessor:  src/bad.c:2:24: error: expected ';' ...
//                                                   src/inc.c:1:10: fatal error: nope.h: ...
//   cc65, ca65, sdasz80 (SDCC's assembler):         src/bad.c:5: Error: Undeclared identifier ...
//                                                   src/w.s:1: Warning: User warning: careful
//   older cc65:                                     src/bad.c(5): Error: ...
//   SDCC (with a message number, maybe more lines): src/bad2.c:2: error 47: indirections to ...
//                                                     from type 'const-char [5] __code'
//   vbcc, vasm (Amiga):                             error 39 in line 3 of "src/bad2.c": invalid ...
//   Open Watcom wcc, wasm (PC):                     src/bad2.c(1): Error! E1009: Expecting ';' ...
//   z88dk: sccz80 as GCC (file:line:col:), z80asm   src/z.asm:2: error: syntax error
//          and its preprocessor                     src/inc.c:1: file 'nope.h' not found
//   C68 (QL): c68                                   "src/bad2.c", line 1: error: unexpected ...
//                                                   "src/bad2.c", line 3: warning [2]: conversion ...
//             qcpp                                  src/inc.c:1: nope.h: No such file or directory
//   RASM (CPC, in colours):                         [src/r.asm:4] expression [NOWHERE] ... not found
//                                                   [src/r.asm:5] Warning: truncating value #12C ...
// Linker messages carry no line (GCC's "file.c:(.text+0x6): undefined reference", SDCC's
// "?ASlink-Warning-...", ld65's temporary .s files that are gone, vlink's "Error 21: x.o (CODE+0x2)",
// wlink's "Error! E2028:" without a file, z88dk's "file.c::main::0::1:4:" whose numbers are no
// source line, as68's "jas: line 2 ( missing ':' )" without a file): they stay in the output only.
'use strict';
const fs = require('fs');
const path = require('path');

const PATTERNS = [
  // z88dk's linker: file::function::n::a:b: no source line - left out (before the GCC form)
  { tool: null, re: /^.+?::[^:]*::\d+::\d+:\d+: / },
  // GCC style: file:line:col: kind: message (also sccz80, SDCC's preprocessor)
  { tool: 'gcc', re: /^(.+?):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/ },
  // vbcc, vasm: error|warning N in line L of "file": message
  { tool: 'vbcc', re: /^(error|warning|fatal error) (\d+) in line (\d+) of "(.+?)": ?(.*)$/ },
  // Open Watcom: file(line): Error!|Warning!|Note! E1009: message
  { tool: 'watcom', re: /^(.+?)\((\d+)\): (Error|Warning|Note)! ([EWN]\d+): (.*)$/ },
  // z88dk's z80asm: file:line: error|warning: message (no column, lower case)
  { tool: 'z88dk', re: /^(.+?):(\d+): (error|warning): (.*)$/ },
  // a missing include without a kind: z88dk's file 'x.h' not found, C68's qcpp x.h: No such file ...
  { tool: 'include', re: /^(.+?):(\d+): (file '.*' not found|\S+: No such file or directory)$/ },
  // C68: "file", line N: error|warning [level]: message
  { tool: 'c68', re: /^"(.+?)", line (\d+): (error|warning)(?: \[(\d+)\])?: (.*)$/ },
  // RASM: [file:line] message, [file:line] Warning: message
  { tool: 'rasm', re: /^\[(.+?):(\d+)\] (Warning: )?(.*)$/ },
  // SDCC: file:line: error|warning N: message
  { tool: 'sdcc', re: /^(.+?):(\d+): (error|warning) (\d+): ?(.*)$/, more: true },
  // cc65 / ca65 / sdas: file:line: Error|Warning|Fatal: message (sdas also "Error: <o> ...")
  { tool: 'cc65', re: /^(.+?):(\d+): (Error|Warning|Fatal|Note): (.*)$/ },
  // older cc65: file(line): Error: message
  { tool: 'cc65', re: /^(.+?)\((\d+)\): (Error|Warning|Fatal|Note): (.*)$/ },
];

function severity(kind) {
  const k = kind.toLowerCase();
  if (k === 'warning') return 'warning';
  if (k === 'note') return 'info';
  return 'error';             // error, fatal error, fatal
}

/** make's "Entering/Leaving directory" lines: where relative paths of a sub-make start. */
const ENTER = /^\S*make(?:\[\d+\])?: Entering directory [`'‘](.*)['’]$/;
const LEAVE = /^\S*make(?:\[\d+\])?: Leaving directory /;

const SKIP = new Set(['.git', 'node_modules', '.retroworkbench', '.vscode']);

/**
 * Files under root whose path ends with rel (a build that ran "cd sub && cc file.c" reports file.c
 * relative to sub). Walks at most `limit` folders, `depth` deep.
 */
function findUnder(root, rel, depth = 6, limit = 2000) {
  const hits = [];
  let seen = 0;
  const walk = (dir, d) => {
    if (d > depth || seen++ > limit || hits.length > 1) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const cand = path.join(dir, rel);
    if (dir !== root && fs.existsSync(cand) && fs.statSync(cand).isFile() && !hits.includes(cand)) hits.push(cand);
    for (const e of entries) if (e.isDirectory() && !SKIP.has(e.name)) walk(path.join(dir, e.name), d + 1);
  };
  walk(root, 0);
  return hits;
}

/**
 * parse(output, cwd, { gccName, includeName }) -> [{ file, line, column, severity, message, code, tool }]
 * gccName names the compiler behind GCC-style messages (z88dk's sccz80 and SDCC's preprocessor
 * write them too), default 'gcc'; includeName the one behind a bare "missing include" line
 * (z88dk, c68), default 'cpp'.
 * file is absolute, line and column count from 1 (column 0 = unknown). A relative path that is not
 * in the build folder is looked for below it (one match only). Messages for files that do not
 * exist are left out (temporary files); the same message twice counts once.
 */
function parse(output, cwd, opts = {}) {
  const found = [], seen = new Set();
  const dirs = [cwd];
  let last = null;                     // an SDCC message that may go on in indented lines
  const located = new Map();           // relative path -> where it was found below cwd (or null)
  const locate = (file) => {
    const here = path.resolve(dirs[dirs.length - 1], file);
    if (path.isAbsolute(file) || fs.existsSync(here)) return here;
    if (!located.has(file)) {
      const hits = findUnder(dirs[dirs.length - 1], file);
      located.set(file, hits.length === 1 ? hits[0] : null);
    }
    return located.get(file) || here;
  };
  for (const raw of String(output).split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;]*m/g, '');      // colours, if a compiler adds them
    let m;
    if ((m = ENTER.exec(line))) { dirs.push(path.resolve(dirs[dirs.length - 1], m[1])); last = null; continue; }
    if (LEAVE.test(line)) { if (dirs.length > 1) dirs.pop(); last = null; continue; }
    if (last && (/^\s*(from|to) type /.test(line) || (/^\s+\S/.test(line) && !/^\s+\d*\s*\|/.test(line)))) {
      last.message = `${last.message.trim()} ${line.trim()}`;
      continue;
    }
    last = null;
    for (const p of PATTERNS) {
      if (!(m = p.re.exec(line))) continue;
      if (!p.tool) break;
      let d;
      if (p.tool === 'gcc') d = { file: m[1], line: +m[2], column: +m[3], severity: severity(m[4]), message: m[5], code: null, tool: opts.gccName || 'gcc' };
      else if (p.tool === 'vbcc') d = { file: m[4], line: +m[3], column: 0, severity: severity(m[1]), message: m[5], code: m[2] };
      else if (p.tool === 'watcom') d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[5], code: m[4] };
      else if (p.tool === 'include') d = { file: m[1], line: +m[2], column: 0, severity: 'error', message: m[3], code: null, tool: opts.includeName || 'cpp' };
      else if (p.tool === 'c68') d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[5], code: m[4] || null };
      else if (p.tool === 'rasm') d = { file: m[1], line: +m[2], column: 0, severity: m[3] ? 'warning' : 'error', message: m[4].trim(), code: null };
      else if (p.tool === 'sdcc') d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[5], code: m[4] };
      else d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[4], code: null };
      d.tool = d.tool || p.tool;
      d.file = locate(d.file.trim());
      if (!fs.existsSync(d.file) || d.line < 1) break;
      const key = `${d.file}:${d.line}:${d.column}:${d.severity}:${d.message}`;
      if (seen.has(key)) break;
      seen.add(key);
      found.push(d);
      if (p.more) last = d;
      break;
    }
  }
  return found;
}

/** The compiler behind GCC-style messages for a kit, from its languages (retrokit.json). */
function gccNameOf(desc) {
  const tools = ((desc && desc.languages) || []).map((l) => String(l.tool || '')).join(' ');
  if (/z88dk/i.test(tools)) return 'z88dk';
  if (/\bSDCC\b/i.test(tools)) return 'sdcc';
  return 'gcc';
}

/** The compiler behind a bare "missing include" line for a kit. */
function includeNameOf(desc) {
  const tools = ((desc && desc.languages) || []).map((l) => String(l.tool || '')).join(' ');
  if (/z88dk/i.test(tools)) return 'z88dk';
  if (/\bC68\b/i.test(tools)) return 'c68';
  return 'cpp';
}

module.exports = { parse, gccNameOf, includeNameOf };
