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

// real output 2026-12-22: vbcc 0.9 (vc +aos68k) + vasmm68k_mot 1.9a, Open Watcom v2 wcc/wasm/wlink,
// z88dk (zcc +zx: sccz80, z80asm, zcpp)
test('vbcc and vasm: "error N in line L of file", source echo lines and vlink left out', () => {
  const root = tree(['src/bad2.c', 'src/warn.c', 'src/inc.c', 'src/a.s']);
  const out = `>int f(int a) { return a }
warning 54 in line 1 of "src/bad2.c": ; expected
>    int x = "text";
error 39 in line 3 of "src/bad2.c": invalid types for assignment
>    undefined_var = 3;
error 82 in line 4 of "src/bad2.c": unknown identifier <undefined_var>
2 errors found!
vbccm68k -quiet "src/bad2.c" -o= "/tmp/fileRirmBB.asm" -hunkdebug -amiga-softfloat  -O=1 -I"$VBCC"/targets/m68k-amigaos/include failed
>int main(void) { int unused; char c = 300;
warning 363 in line 1 of "src/warn.c": constant implicitly truncated
>#include "nope.h"
error 248 in line 1 of "src/inc.c": file 'nope.h' not found
fileha7mGF.o: In "_main":
Error 21: fileha7mGF.o (CODE+0x2): Reference to undefined symbol _g.

error 2 in line 2 of "src/a.s": unknown mnemonic <bogus>
>	bogus d0
vasm 1.9a (c) in 2002-2022 Volker Barthelmann
`;
  assert.deepStrictEqual(short(parse(out, root)), [
    'bad2.c:1:0 warning vbcc #54: ; expected',
    'bad2.c:3:0 error vbcc #39: invalid types for assignment',
    'bad2.c:4:0 error vbcc #82: unknown identifier <undefined_var>',
    'warn.c:1:0 warning vbcc #363: constant implicitly truncated',
    "inc.c:1:0 error vbcc #248: file 'nope.h' not found",
    'a.s:2:0 error vbcc #2: unknown mnemonic <bogus>',
  ]);
});

test('Open Watcom: file(line): Error!/Warning!/Note! with codes, wlink left out', () => {
  const root = tree(['src/bad2.c', 'src/inc.c', 'src/w.asm']);
  const out = `src/bad2.c(1): Error! E1009: Expecting ';' but found '}'
src/bad2.c(3): Warning! W102: Type mismatch (warning)
src/bad2.c(3): Note! N2003: source conversion type is 'char *'
src/bad2.c(4): Error! E1011: Symbol 'undefined_var' has not been declared
src/inc.c(1): Error! E1055: Unable to open 'nope.h'
Error! E2028: g_ is an undefined reference
file link.obj(link.obj): undefined symbol g_
src/w.asm(5): Error! E032: Syntax error
`;
  assert.deepStrictEqual(short(parse(out, root)), [
    "bad2.c:1:0 error watcom #E1009: Expecting ';' but found '}'",
    'bad2.c:3:0 warning watcom #W102: Type mismatch (warning)',
    "bad2.c:3:0 info watcom #N2003: source conversion type is 'char *'",
    "bad2.c:4:0 error watcom #E1011: Symbol 'undefined_var' has not been declared",
    "inc.c:1:0 error watcom #E1055: Unable to open 'nope.h'",
    'w.asm:5:0 error watcom #E032: Syntax error',
  ]);
});

test('z88dk: sccz80 in GCC form named z88dk, z80asm, preprocessor, linker line left out', () => {
  const root = tree(['src/bad2.c', 'src/inc.c', 'src/link2.c', 'src/z.asm', 'src/w4.c']);
  const out = `src/bad2.c:1:25: fatal error: Expected ';'
Compilation aborted
src/w4.c:4:14: warning: Incompatible pointer type to non-pointer. From char * s to int i [-Wincompatible-pointer-types]
src/inc.c:1: file 'nope.h' not found
src/link2.c::main::0::1:4: error: undefined symbol: _g
  ^---- _g
src/z.asm:2: error: syntax error
  ^---- bogus
src/z.asm:3: error: undefined symbol: nowhere
  ^---- nowhere
`;
  assert.deepStrictEqual(short(parse(out, root, { gccName: 'z88dk', includeName: 'z88dk' })), [
    "bad2.c:1:25 error z88dk: Expected ';'",
    'w4.c:4:14 warning z88dk: Incompatible pointer type to non-pointer. From char * s to int i [-Wincompatible-pointer-types]',
    "inc.c:1:0 error z88dk: file 'nope.h' not found",
    'z.asm:2:0 error z88dk: syntax error',
    'z.asm:3:0 error z88dk: undefined symbol: nowhere',
  ]);
});

test('the compiler name for GCC-style messages comes from the kit', () => {
  const { gccNameOf } = require('../../src/problems');
  assert.strictEqual(gccNameOf({ languages: [{ id: 'c', tool: 'z88dk (zcc +zx, sccz80, classic library)' }] }), 'z88dk');
  assert.strictEqual(gccNameOf({ languages: [{ id: 'c', tool: 'SDCC (-mz80, kit crt0 at &4000)' }, { id: 'asm', tool: 'RASM' }] }), 'sdcc');
  assert.strictEqual(gccNameOf({ languages: [{ id: 'c', tool: 'GCC 13 m68k-atari-mintelf' }] }), 'gcc');
  assert.strictEqual(gccNameOf({}), 'gcc');
});

// real output 2026-12-22: xtc68 (qcc -O -ms: qcpp, c68, as68, qld) and RASM (CPC kit)
test('C68: "file", line N: error|warning [level], qcpp include, as68 and qld left out', () => {
  const root = tree(['src/bad2.c', 'src/warn.c', 'src/inc.c']);
  const out = `"src/bad2.c", line 1: error: unexpected symbol '}' found
"src/bad2.c", line 3: warning [2]: conversion between incompatible types 'pointer to char' and 'int'
"src/bad2.c", line 4: error: undefined identifier 'undefined_var'
"src/warn.c", line 1: warning [3]: constant 300 not within range of type 'char'
x: dataspace 100 (64)
src/inc.c:1: nope.h: No such file or directory
Undefined Symbols:        1
jas: line 2 ( missing ':' )
`;
  assert.deepStrictEqual(short(parse(out, root, { includeName: 'c68' })), [
    "bad2.c:1:0 error c68: unexpected symbol '}' found",
    "bad2.c:3:0 warning c68 #2: conversion between incompatible types 'pointer to char' and 'int'",
    "bad2.c:4:0 error c68: undefined identifier 'undefined_var'",
    "warn.c:1:0 warning c68 #3: constant 300 not within range of type 'char'",
    'inc.c:1:0 error c68: nope.h: No such file or directory',
  ]);
});

test('RASM: [file:line] in colours, warnings; a build in build/ with ../ paths', () => {
  const root = tree(['src/r.asm', 'samples/hello.asm', 'build/x', 'lib/y']);
  const out = '\x1b[32mPre-processing [src/r.asm]\n\x1b[0m\x1b[32mAssembling\n' +
    '\x1b[0m\x1b[31m[src/r.asm:4] expression [NOWHERE] keyword [NOWHERE] not found in variables, labels or aliases\n' +
    '\x1b[0m\x1b[33m[src/r.asm:5] Warning: truncating value #12C to #2C\n\x1b[0m\x1b[31m1 error\n\x1b[0m' +
    '[../samples/hello.asm:7] unknown instruction\n';
  assert.deepStrictEqual(short(parse(out, root)), [
    'r.asm:4:0 error rasm: expression [NOWHERE] keyword [NOWHERE] not found in variables, labels or aliases',
    'r.asm:5:0 warning rasm: truncating value #12C to #2C',
    'hello.asm:7:0 error rasm: unknown instruction',
  ]);
});

test('the compiler name for a bare missing include comes from the kit', () => {
  const { includeNameOf } = require('../../src/problems');
  assert.strictEqual(includeNameOf({ languages: [{ id: 'c', tool: 'C68 via xtc68 (qcc -ms)' }] }), 'c68');
  assert.strictEqual(includeNameOf({ languages: [{ id: 'c', tool: 'z88dk (zcc +zx)' }] }), 'z88dk');
  assert.strictEqual(includeNameOf({}), 'cpp');
});
