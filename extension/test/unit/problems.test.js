'use strict';
// The outputs below are real, copied from the kits' compilers on 2026-12-21: cc65 2.19 (cl65 -t
// atari), ca65, ld65, SDCC 4.5.0 (-mz80), sdasz80, m68k-atari-mintelf-gcc 13.5.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parse } = require('../../src/problems');

function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-pm-'));
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), '');
  }
  return root;
}
const short = (ds) => ds.map((d) => `${path.basename(d.file)}:${d.line}:${d.column} ${d.severity} ${d.tool}${d.code ? ' #' + d.code : ''}: ${d.message}`);

test('cc65 and ca65: errors and warnings, summary and temporary files left out', () => {
  const root = tree(['src/bad.c', 'src/warn.c', 'src/bad.s', 'src/w.s']);
  const out = `src/bad.c:2: Error: ';' expected
src/bad.c:4: Warning: Converting pointer to integer without a cast
src/bad.c:5: Error: Undeclared identifier 'undefined_var'
3 errors and 1 warnings generated.
src/warn.c:1: Warning: Variable 'unused' is defined but never used
src/bad.s:2: Error: Expected ‘:’ after identifier to form a label but found ‘end-of-line’
src/w.s:1: Warning: User warning: careful
src/w.s:2: Error: Range error (4096 not in [0..255])
link.c.48690.0.s:27: Warning: Unresolved external ‘_g’
ld65: Error: 1 unresolved external(s) found - cannot create output file
make: *** [Makefile:12: build/game.xex] Error 1
`;
  const ds = parse(out, root);
  assert.deepStrictEqual(short(ds), [
    "bad.c:2:0 error cc65: ';' expected",
    'bad.c:4:0 warning cc65: Converting pointer to integer without a cast',
    "bad.c:5:0 error cc65: Undeclared identifier 'undefined_var'",
    "warn.c:1:0 warning cc65: Variable 'unused' is defined but never used",
    'bad.s:2:0 error cc65: Expected ‘:’ after identifier to form a label but found ‘end-of-line’',
    'w.s:1:0 warning cc65: User warning: careful',
    'w.s:2:0 error cc65: Range error (4096 not in [0..255])',
  ]);
  assert.strictEqual(ds[0].file, path.join(root, 'src/bad.c'));
});

test('older cc65 form file(line)', () => {
  const root = tree(['main.c']);
  assert.deepStrictEqual(short(parse('main.c(7): Fatal: Too many errors\n', root)), ['main.c:7:0 error cc65: Too many errors']);
});

test('SDCC: message numbers, continuation lines, preprocessor errors, sdasz80', () => {
  const root = tree(['src/bad2.c', 'src/warn.c', 'src/inc.c', 'src/z.s']);
  const out = `src/bad2.c:2: error 47: indirections to different types assignment
from type 'const-char [5] __code'
  to type 'int auto'
src/bad2.c:3: error 20: Undefined identifier 'undefined_var'
src/warn.c:1: warning 158: overflow in implicit constant conversion
src/warn.c:1: warning 85: in function main unreferenced local variable : 'unused'
src/inc.c:1:10: fatal error: nope.h: No such file or directory
    1 | #include "nope.h"
      |          ^~~~~~~~
compilation terminated.
subprocess error 256

?ASlink-Warning-Undefined Global '_g' referenced by module 'link'
src/z.s:2: Error: <o> .org in REL area or directive / mnemonic error
src/z.s:3: Error: <u> undefined symbol encountered during assembly
removing z.rel
`;
  assert.deepStrictEqual(short(parse(out, root)), [
    "bad2.c:2:0 error sdcc #47: indirections to different types assignment from type 'const-char [5] __code' to type 'int auto'",
    "bad2.c:3:0 error sdcc #20: Undefined identifier 'undefined_var'",
    'warn.c:1:0 warning sdcc #158: overflow in implicit constant conversion',
    "warn.c:1:0 warning sdcc #85: in function main unreferenced local variable : 'unused'",
    'inc.c:1:10 error gcc: nope.h: No such file or directory',
    'z.s:2:0 error cc65: <o> .org in REL area or directive / mnemonic error',
    'z.s:3:0 error cc65: <u> undefined symbol encountered during assembly',
  ]);
});

test('SDCC continuation lines join the message, indented or "from type"/"to type"', () => {
  const root = tree(['a.c']);
  const [d] = parse("a.c:2: error 47: indirections to different types assignment\n  from type 'char'\n  to type 'int'\n", root);
  assert.strictEqual(d.message, "indirections to different types assignment from type 'char' to type 'int'");
});

test('GCC: columns, notes, caret lines and "In function" left out, linker without a line left out', () => {
  const root = tree(['src/bad.c']);
  const out = `src/bad.c: In function 'f':
src/bad.c:2:24: error: expected ';' before '}' token
    2 | int f(int a) { return a }
      |                        ^~
      |                        ;
src/bad.c: In function 'main':
src/bad.c:4:13: warning: initialization of 'int' from 'char *' makes integer from pointer without a cast [-Wint-conversion]
src/bad.c:5:5: error: 'undefined_var' undeclared (first use in this function)
src/bad.c:5:5: note: each undeclared identifier is reported only once for each function it appears in
/opt/cross/bin/ld: /tmp/ccuogoRu.o: in function \`main':
link.c:(.text+0x6): undefined reference to \`g'
collect2: error: ld returned 1 exit status
`;
  assert.deepStrictEqual(short(parse(out, root)), [
    "bad.c:2:24 error gcc: expected ';' before '}' token",
    "bad.c:4:13 warning gcc: initialization of 'int' from 'char *' makes integer from pointer without a cast [-Wint-conversion]",
    "bad.c:5:5 error gcc: 'undefined_var' undeclared (first use in this function)",
    'bad.c:5:5 info gcc: each undeclared identifier is reported only once for each function it appears in',
  ]);
});

test('sub-makes: paths start in the folder make entered; colours and doubles removed', () => {
  const root = tree(['core/game.c', 'clients/c64/main.c']);
  const out = `make -C ../../core
make[1]: Entering directory '${path.join(root, 'core')}'
game.c:10: Error: Bad thing
make[1]: Leaving directory '${path.join(root, 'core')}'
main.c:3: Warning: \x1b[1mfine\x1b[0m
main.c:3: Warning: fine
`;
  const ds = parse(out, path.join(root, 'clients/c64'));
  assert.deepStrictEqual(ds.map((d) => [path.relative(root, d.file), d.line, d.message]), [
    ['core/game.c', 10, 'Bad thing'],
    ['clients/c64/main.c', 3, 'fine'],
  ]);
});

test('absolute paths are kept', () => {
  const root = tree(['x/y.c']);
  const f = path.join(root, 'x/y.c');
  assert.strictEqual(parse(`${f}:1:2: warning: hm\n`, '/').length, 1);
});

test('a build that changed folder: a file found once below the build folder is used, two are not', () => {
  const root = tree(['core/broken.c', 'a/same.c', 'b/same.c', '.git/x/hidden.c']);
  const ds = parse('broken.c:3: Error: Undeclared identifier\nsame.c:1: Error: which one\nhidden.c:1: Error: no\n', root);
  assert.deepStrictEqual(ds.map((d) => path.relative(root, d.file)), ['core/broken.c']);
});
