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
// Linker messages carry no line (GCC's "file.c:(.text+0x6): undefined reference", SDCC's
// "?ASlink-Warning-...", ld65's temporary .s files that are gone): they stay in the output only.
'use strict';
const fs = require('fs');
const path = require('path');

const PATTERNS = [
  // GCC style: file:line:col: kind: message
  { tool: 'gcc', re: /^(.+?):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/ },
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
    if (dir !== root && fs.existsSync(cand) && fs.statSync(cand).isFile()) hits.push(cand);
    for (const e of entries) if (e.isDirectory() && !SKIP.has(e.name)) walk(path.join(dir, e.name), d + 1);
  };
  walk(root, 0);
  return hits;
}

/**
 * parse(output, cwd) -> [{ file, line, column, severity, message, code, tool }]
 * file is absolute, line and column count from 1 (column 0 = unknown). A relative path that is not
 * in the build folder is looked for below it (one match only). Messages for files that do not
 * exist are left out (temporary files); the same message twice counts once.
 */
function parse(output, cwd) {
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
      let d;
      if (p.tool === 'gcc') d = { file: m[1], line: +m[2], column: +m[3], severity: severity(m[4]), message: m[5], code: null };
      else if (p.tool === 'sdcc') d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[5], code: m[4] };
      else d = { file: m[1], line: +m[2], column: 0, severity: severity(m[3]), message: m[4], code: null };
      d.tool = p.tool;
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

module.exports = { parse };
