// Every name the sources use is declared: a missing require only shows when that line runs (New project was broken that way from
// 0.1.25 to 0.1.27). Checked by the TypeScript that VS Code brings along; skipped where there is none.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const LIB = 'extensions/node_modules/typescript/lib/typescript.js';
const EXT = path.join(__dirname, '../..');

/** VS Code's own typescript.js, beside the program node.sh runs or in the usual places. */
function typescript() {
  const near = path.dirname(process.execPath);
  const apps = [path.join(near, 'resources/app'), path.join(near, '../Resources/app'), '/snap/code/current/usr/share/code/resources/app',
    '/usr/share/code/resources/app', '/Applications/Visual Studio Code.app/Contents/Resources/app'];
  // some versions have a folder named by the commit in between
  for (const d of [near, '/usr/share/code']) for (const x of fs.existsSync(d) ? fs.readdirSync(d) : []) apps.push(path.join(d, x, 'resources/app'));
  const f = apps.map((a) => path.join(a, LIB)).find((p) => fs.existsSync(p));
  return f ? require(f) : null;
}

const ts = typescript();
const undeclared = (files) => {
  const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, noLib: false, types: [], target: ts.ScriptTarget.ES2022, lib: ['lib.es2023.d.ts'], module: ts.ModuleKind.CommonJS, skipLibCheck: true, noResolve: true });
  const known = new Set(['require', 'module', 'exports', 'process', 'console', 'Buffer', '__dirname', '__filename', 'setTimeout', 'clearTimeout',
    'setInterval', 'clearInterval', 'setImmediate', 'fetch', 'URL', 'AbortController', 'AbortSignal', 'TextDecoder', 'TextEncoder', 'performance']);
  return files.flatMap((f) => program.getSemanticDiagnostics(program.getSourceFile(f))
    .filter((d) => [2304, 2552, 2580, 2584, 18004].includes(d.code))
    .map((d) => ({ name: d.file.text.substr(d.start, d.length), line: d.file.getLineAndCharacterOfPosition(d.start).line + 1 }))
    .filter((x) => !known.has(x.name)).map((x) => `${path.basename(f)}:${x.line} ${x.name}`));
};

test('every name in src/ is declared', { skip: ts ? false : 'no TypeScript found (it comes with VS Code)' }, () => {
  const files = fs.readdirSync(path.join(EXT, 'src')).filter((f) => f.endsWith('.js')).map((f) => path.join(EXT, 'src', f));
  assert.ok(files.length > 20);
  assert.deepStrictEqual(undeclared(files), []);
});
