'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readProject, match, DEFAULT_SHOT_MS } = require('../../src/project');

function project(data) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-p-'));
  fs.writeFileSync(path.join(root, 'retroworkbench.json'), typeof data === 'string' ? data : JSON.stringify(data));
  return root;
}

test('no project file = null', () => assert.strictEqual(readProject(fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-e-'))), null));

test('machines get absolute paths, build default make, shot defaults from the top', () => {
  const root = project({ name: 'Game', shot: { ms: 5000, keys: 'wait 1s' }, machines: {
    c64: { dir: 'clients/c64', program: 'clients/c64/g.prg', shot: { keys: 'key SPACE' } },
    cpc: { program: 'G.BIN', build: null, shot: { ms: 9000 } },
  } });
  const p = readProject(root);
  assert.deepStrictEqual(p.problems, []);
  assert.strictEqual(p.name, 'Game');
  const [c64, cpc] = p.machines;
  assert.deepStrictEqual(c64, { machine: 'c64', dir: path.join(root, 'clients/c64'), build: 'make', program: path.join(root, 'clients/c64/g.prg'), run: null, map: null, disk: null, shot: { ms: 5000, keys: 'key SPACE', command: null, outputs: ['build/shot.png', 'build/shot.txt'] } });
  assert.deepStrictEqual([cpc.dir, cpc.build, cpc.shot.ms, cpc.shot.keys], [root, null, 9000, 'wait 1s']);
});

test('a machine can bring its own shot command and outputs', () => {
  const p = readProject(project({ machines: {
    ql: { program: 'q', shot: { command: 'make shot SHOT_MS={ms} KEYS={keys}', outputs: ['build/shot.png'] } },
    bad: { program: 'b', shot: { command: 3, outputs: 'x' } },
  } }));
  assert.deepStrictEqual(p.machines[0].shot, { ms: DEFAULT_SHOT_MS, keys: '', command: 'make shot SHOT_MS={ms} KEYS={keys}', outputs: ['build/shot.png'] });
  assert.strictEqual(p.problems.length, 2);
});

test('problems are reported, good machines kept', () => {
  const p = readProject(project({ machines: { a: { dir: 'x' }, b: 'nope', c: { program: 'c', shot: { ms: -1 } }, d: { program: 'd' } } }));
  assert.strictEqual(p.problems.length, 3);
  assert.deepStrictEqual(p.machines.map((m) => m.machine), ['c', 'd']);
  assert.strictEqual(p.machines[1].shot.ms, DEFAULT_SHOT_MS);
  assert.match(readProject(project('{')).problems[0], /no valid JSON/);
});

test('match pairs targets with kits', () => {
  const kits = [{ desc: { machine: 'c64' } }, { desc: { machine: 'zx-spectrum' } }];
  const p = readProject(project({ machines: { c64: { program: 'a' }, cpc: { program: 'b' } } }));
  const m = match(p, kits);
  assert.deepStrictEqual(m.targets.map((t) => [t.machine, !!t.kit]), [['c64', true], ['cpc', false]]);
  assert.deepStrictEqual(m.otherKits.map((k) => k.desc.machine), ['zx-spectrum']);
  assert.strictEqual(match(null, kits).otherKits.length, 2);
});

test('compare: the reference and ignore patterns; a wrong reference is a problem', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { readProject } = require('../../src/project');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-cmp-'));
  const write = (o) => fs.writeFileSync(path.join(d, 'retroworkbench.json'), JSON.stringify(o));
  const machines = { c64: { program: 'a.prg' }, zx: { program: 'a.tap' } };
  write({ machines, compare: { reference: 'c64', ignore: ['\\+ FUJINET$'] } });
  let p = readProject(d);
  assert.deepStrictEqual(p.compare, { reference: 'c64', ignore: ['\\+ FUJINET$'] });
  assert.deepStrictEqual(p.problems, []);
  write({ machines });
  assert.strictEqual(readProject(d).compare, null);
  write({ machines, compare: { reference: 'apple2' } });
  p = readProject(d);
  assert.match(p.problems.join(), /compare.reference must be one of the project's machines \(c64, zx\)/);
  fs.rmSync(d, { recursive: true });
});

test('disk: off by default, true for all, per machine true/false/path; diskPath beside the program', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { readProject, diskPath } = require('../../src/project');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-disk-'));
  const write = (o) => fs.writeFileSync(path.join(d, 'retroworkbench.json'), JSON.stringify(o));
  write({ machines: { c64: { program: 'c/game.prg' } } });
  assert.strictEqual(readProject(d).machines[0].disk, null);
  write({ disk: true, machines: { c64: { program: 'c/game.prg' }, apple2: { program: 'a/game.po' }, zx: { program: 'z/game.tap', disk: false }, cpc: { program: 'p/GAME.BIN', disk: 'disks/game.dsk' } } });
  const p = readProject(d), m = Object.fromEntries(p.machines.map((x) => [x.machine, x]));
  assert.deepStrictEqual(p.problems, []);
  assert.strictEqual(diskPath(m.c64, '.d64'), path.join(d, 'c/game.d64'));
  assert.strictEqual(diskPath(m.apple2, '.po'), path.join(d, 'a/game.po'), 'an image program keeps its name');
  assert.strictEqual(diskPath(m.zx, '.tap'), null);
  assert.strictEqual(diskPath(m.cpc, '.dsk'), path.join(d, 'disks/game.dsk'));
  write({ disk: 'yes', machines: { c64: { program: 'a.prg', disk: 3 } } });
  assert.match(readProject(d).problems.join(), /disk must be true or false.*machines.c64: disk must be true, false or a path/);
  fs.rmSync(d, { recursive: true });
});

test('run: the project\'s own command for Run', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-run-'));
  fs.writeFileSync(path.join(root, 'retroworkbench.json'), JSON.stringify({ machines: { ql: { program: 'a', run: 'make run' }, c64: { program: 'b' }, cpc: { program: 'c', run: 5 } } }));
  const p = readProject(root);
  assert.deepStrictEqual(p.machines.map((m) => m.run), ['make run', null, null]);
  assert.deepStrictEqual(p.problems, ['machines.cpc: run must be a command line']);
});
