'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const np = require('../../src/newproject');
const kits = require('../../src/kits');
const project = require('../../src/project');
const { run } = require('../../src/runner');

function tmpdir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'rwb-n-')); }

// A kit whose make new writes platforms/MACHINE/ with a Makefile like the real templates: make
// -s program prints the program's absolute path, and stops when it cannot find the kit (DEV)
// unless the kit lies next to the project.
function fakeKit(base, machine, ext) {
  const dir = path.join(base, `kit-${machine}`);
  fs.mkdirSync(path.join(dir, 'template'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'template', 'Makefile'), [
    'DEV ?= $(firstword $(wildcard $(abspath ../../../kit-MACHINE)))',
    'ifeq ($(DEV),)',
    '$(error kit not found: make DEV=)',
    'endif',
    'program:',
    `\t@echo $(CURDIR)/@NAME@.${ext}`, ''].join('\n').replace('MACHINE', machine));
  fs.writeFileSync(path.join(dir, 'new.sh'),
    'set -e; t="$1/platforms/' + machine + '"; [ ! -e "$t" ]; mkdir -p "$1/core" "$t"\n' +
    'sed "s/@NAME@/$2/" template/Makefile > "$t/Makefile"\n');
  const desc = {
    retrokit: '0.1', kit: `kit-${machine}`, machine, name: machine.toUpperCase(), setup: {},
    program: { formats: [ext], give_as: {} },
    commands: { check: 'true', build: 'make', run: 'true {file}', shot: 'true {file}', new: 'sh new.sh {dir} {name}' },
    shot: { outputs: [], shot_ms: {} },
    template: { core: 'template/core', machine: 'template', creates: `platforms/${machine}`, program: 'make -s program' },
  };
  fs.writeFileSync(path.join(dir, 'retrokit.json'), JSON.stringify(desc));
  return kits.readKit(dir);
}

test('slug: lower case letters and digits, else hello', () => {
  assert.strictEqual(np.slug('My Game 2!'), 'mygame2');
  assert.strictEqual(np.slug('***'), 'hello');
  assert.strictEqual(np.slug(''), 'hello');
});

test('newKits keeps only kits with commands.new and a template', () => {
  const base = tmpdir();
  const a = fakeKit(base, 'aa', 'prg');
  const b = { dir: '/x', desc: { ...a.desc, commands: { ...a.desc.commands, new: undefined } } };
  assert.deepStrictEqual(np.newKits([a, b]).map((k) => k.desc.machine), ['aa']);
});

test('lastLine takes the last line that is not empty', () => {
  assert.strictEqual(np.lastLine('make: Entering\n/p/x.prg\n\n'), '/p/x.prg');
  assert.strictEqual(np.lastLine(''), '');
});

test('create: make new per kit, the program from make -s program, DEV= when the kit is elsewhere', async () => {
  const base = tmpdir(), elsewhere = tmpdir();
  const a = fakeKit(base, 'aa', 'prg'), b = fakeKit(base, 'bb', 'tap');
  // make splits paths at spaces: refused before any kit writes
  assert.match(np.refuse(path.join(base, 'My Game'), [a, b]), /a space/);
  assert.match(np.badPath('/x/it\'s'), /"'"/);
  assert.strictEqual(np.badPath('/home/me/retro/my-game_2'), null);
  // next to the kits: found by the template's own search; the name may have spaces
  const root = path.join(base, 'my-game');
  assert.strictEqual(np.refuse(root, [a, b]), null);
  const r = await np.create({ root, name: 'My Game', kits: [a, b], run });
  assert.deepStrictEqual(r.results.map((x) => x.ok), [true, true], JSON.stringify(r.results));
  assert.deepStrictEqual(r.data.machines, {
    aa: { dir: 'platforms/aa', build: 'make', program: 'platforms/aa/mygame.prg' },
    bb: { dir: 'platforms/bb', build: 'make', program: 'platforms/bb/mygame.tap' },
  });
  assert.strictEqual(r.data.name, 'My Game');
  const file = np.writeProject(root, r.data);
  const p = project.readProject(root);
  assert.deepStrictEqual(p.problems, []);
  assert.strictEqual(p.machines[0].program, path.join(root, 'platforms/aa/mygame.prg'));
  assert.ok(fs.existsSync(file));
  // a second time: refused before any kit writes
  assert.match(np.refuse(root, [a, b]), /has a retroworkbench.json/);
  fs.unlinkSync(file);
  assert.match(np.refuse(root, [a, b]), /platforms.aa exists already/);
  // far from the kits: the build command carries DEV=
  const far = path.join(elsewhere, 'game');
  const f = await np.create({ root: far, name: 'game', kits: [a], run });
  assert.strictEqual(f.data.machines.aa.build, `make DEV=${a.dir}`);
  assert.strictEqual(f.data.machines.aa.program, 'platforms/aa/game.prg');
  assert.deepStrictEqual(f.kitFolders, [a.dir]);
  assert.deepStrictEqual(r.kitFolders, []);
  // the project's window then finds the kit through its settings, kept beside other settings
  fs.mkdirSync(path.join(far, '.vscode'));
  fs.writeFileSync(path.join(far, '.vscode', 'settings.json'), '{ "editor.tabSize": 2, "retroWorkbench.kitFolders": ["/k"] }');
  np.writeProject(far, f.data, f.kitFolders);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(far, '.vscode', 'settings.json'), 'utf8')),
    { 'editor.tabSize': 2, 'retroWorkbench.kitFolders': ['/k', a.dir] });
});

test('create: a kit whose make new fails is reported and left out', async () => {
  const base = tmpdir();
  const a = fakeKit(base, 'aa', 'prg'), b = fakeKit(base, 'bb', 'tap');
  const root = path.join(base, 'g');
  fs.mkdirSync(path.join(root, 'platforms', 'bb'), { recursive: true });   // bb's make new refuses
  const r = await np.create({ root, name: 'g', kits: [a, b], run });
  assert.deepStrictEqual(r.results.map((x) => [x.machine, x.ok]), [['aa', true], ['bb', false]]);
  assert.deepStrictEqual(Object.keys(r.data.machines), ['aa']);
});

// the real C64 kit, when it lies next to the workbench: its make new and make -s program need
// no compiler
const c64 = path.resolve(__dirname, '../../../../development-kit-c64-and-fujinet');
test('create with the real C64 kit', { skip: !fs.existsSync(path.join(c64, 'retrokit.json')) && 'no C64 kit next to the workbench' }, async () => {
  const kit = kits.readKit(c64);
  assert.deepStrictEqual(kit.problems, []);
  const root = path.join(tmpdir(), 'space-race');
  const r = await np.create({ root, name: 'Space Race', kits: [kit], run });
  assert.ok(r.results[0].ok, r.results[0].text);
  assert.deepStrictEqual(r.data.machines.c64, { dir: 'platforms/c64', build: `make DEV=${c64}`, program: 'platforms/c64/spacerace.prg', shot: { ms: kit.desc.template.shot_ms } });
  assert.deepStrictEqual(r.data.tests, np.FIRST_TESTS);
  assert.ok(fs.existsSync(path.join(root, 'core', 'main.c')));
  assert.ok(fs.existsSync(path.join(root, 'platforms', 'c64', 'platform.c')));
});

test('programName: the name the machines have, else the project name', () => {
  assert.strictEqual(np.programName({ name: 'Space Race', machines: { c64: { program: 'platforms/c64/hello.prg' }, xl: { program: 'platforms/atari-xl/hello.xex' } } }), 'hello');
  assert.strictEqual(np.programName({ name: 'Space Race', machines: {} }), 'spacerace');
  assert.strictEqual(np.programName({ name: 'Integration test', machines: { c64: { program: 'c64.prg' }, xl: { program: 'xl.xex' } } }), 'integrationtest');
  assert.strictEqual(np.programName({ name: 'Quest', machines: { c64: { program: 'clients/c64/Quest-C64.prg' } } }), 'quest');
});

test('add machines: make new into the project, merged into its file, all else kept', async () => {
  const base = tmpdir();
  const a = fakeKit(base, 'aa', 'prg'), b = fakeKit(base, 'bb', 'xex');
  const root = path.join(base, 'game');
  const r0 = await np.create({ root, name: 'Game', kits: [a], run });
  r0.data.compare = { reference: 'aa', ignore: ['X'] };
  r0.data.machines.aa.shot = { keys: 'wait 1000' };
  np.writeProject(root, r0.data);
  const data = JSON.parse(fs.readFileSync(path.join(root, project.FILE), 'utf8'));
  assert.match(np.refuseAdd(root, data, [a]), /aa is in the project already/);
  assert.strictEqual(np.refuseAdd(root, data, [b]), null);
  assert.strictEqual(np.coreNote(root), null);
  const r = await np.addMachines({ root, kits: [b], run });
  assert.deepStrictEqual(r.results.map((x) => x.ok), [true]);
  const after = JSON.parse(fs.readFileSync(path.join(root, project.FILE), 'utf8'));
  assert.deepStrictEqual(Object.keys(after.machines), ['aa', 'bb']);
  assert.strictEqual(after.machines.bb.program, 'platforms/bb/game.xex');
  assert.deepStrictEqual(after.compare, { reference: 'aa', ignore: ['X'] });
  assert.deepStrictEqual(after.machines.aa.shot, { keys: 'wait 1000' });
  assert.deepStrictEqual(project.readProject(root).problems, []);
  assert.match(np.refuseAdd(root, after, [b]), /bb is in the project already/);
});

test('add machines: a project without core/ gets the note', () => {
  const root = tmpdir();
  assert.match(np.coreNote(root), /no core\/ folder/);
});

test('add the real C64 kit to a project', { skip: !fs.existsSync(path.join(c64, 'retrokit.json')) && 'no C64 kit next to the workbench' }, async () => {
  const base = tmpdir();
  const other = fakeKit(base, 'aa', 'prg');
  const root = path.join(base, 'hello');
  np.writeProject(root, (await np.create({ root, name: 'hello', kits: [other], run })).data);
  fs.writeFileSync(path.join(root, 'core', 'main.c'), '/* mine */\n');
  const r = await np.addMachines({ root, kits: [kits.readKit(c64)], run });
  assert.ok(r.results[0].ok, r.results[0].text);
  assert.strictEqual(fs.readFileSync(path.join(root, 'core', 'main.c'), 'utf8'), '/* mine */\n');   // kept
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, project.FILE), 'utf8')).machines.c64.program, 'platforms/c64/hello.prg');
});
