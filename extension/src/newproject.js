// New project: the kits' own `make new` (retrokit.json commands.new) writes the folders, the
// workbench only calls it and then writes retroworkbench.json. The kits work without the
// workbench (CONCEPT.md section 7): nothing here knows how a machine's template looks.
// No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const kits = require('./kits');
const project = require('./project');
const starters = require('./starters');

/** The program name the kits get: lower case letters and digits only, like their make new. */
function slug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'hello';
}

/** Kits that can start a project (commands.new and a template). */
function newKits(list) {
  return list.filter((k) => k.desc && k.desc.commands && k.desc.commands.new && k.desc.template);
}

/**
 * Why a folder cannot take a new project, or null: it must not hold a project file, nor a
 * folder one of the kits would write (each kit's make new refuses that too, but only after
 * the kits before it have written theirs).
 */
function refuse(root, list) {
  const bad = badPath(root);
  if (bad) return bad;
  if (fs.existsSync(path.join(root, project.FILE))) return `${root} has a ${project.FILE} already`;
  for (const k of list) {
    const p = path.join(root, k.desc.template.creates);
    if (fs.existsSync(p)) return `${p} exists already`;
  }
  return null;
}

/**
 * Why make cannot take this folder, or null: Makefiles split paths at spaces, and the kits'
 * command lines quote with ' (a space in "My Game" breaks the build, the shot and the disk).
 */
function badPath(p) {
  const m = /[^A-Za-z0-9_.\/+,@%=:~-]/.exec(p);
  return m ? `${p}: make cannot work in a path with ${m[0] === ' ' ? 'a space' : `"${m[0]}"`} in it (use letters, digits, - and _)` : null;
}

/** The last line of a command's output that is not empty: what make -s program prints. */
function lastLine(output) {
  return String(output).split('\n').map((s) => s.trim()).filter(Boolean).pop() || '';
}

/**
 * Makes the project in ROOT with the kits in LIST: each kit's make new, then in the folder it
 * made the template's program command (make -s program) for the program's path. A project
 * that does not lie next to a kit (nor has it in devkits/) finds it only with DEV=: then the
 * machine's build command carries it.
 *
 * server: the id of a server project (starters.js) or null: its program and server come in place of the hello program.
 *
 * create({ root, name, kits, run, log, server }) -> { data, results: [{ machine, ok, text }], kitFolders }
 * data is the retroworkbench.json content (machines that failed are left out), not written yet;
 * kitFolders the kits the project's Makefiles did not find (the workbench would not find them
 * from the project's window either: writeProject puts them into its settings).
 */
async function create({ root, name, kits: list, run, log = () => {}, server = null }) {
  fs.mkdirSync(root, { recursive: true });
  const { results, machines, kitFolders } = await makeMachines({ root, progName: slug(name), kits: list, run, log });
  const data = { retroworkbench: '0.1', name, shot: { ms: project.DEFAULT_SHOT_MS, keys: '' }, machines, tests: FIRST_TESTS };
  if (server && Object.keys(machines).length) {
    Object.assign(data, starters.write(root, server));
    starters.networkCommands(root, machines);
  }
  return { data, results, kitFolders };
}

/** Two tests for the program every kit's make new writes (template/core/main.c): a start to change. */
const FIRST_TESTS = [
  { name: 'says hello', expect: ['HELLO FROM THE', 'PRESS KEYS'] },
  { name: 'counts keys', keys: 'type AB', expect: ['**'], not: ['BYE'] },
];

/** Each kit's make new into ROOT, then its program command: { results, machines, kitFolders }. */
async function makeMachines({ root, progName, kits: list, run, log = () => {} }) {
  const results = [], machines = {}, kitFolders = [];
  for (const k of list) {
    const machine = k.desc.machine, t = k.desc.template;
    const cmd = kits.fill(k.desc.commands.new, { dir: root, name: progName });
    log(`\n[${machine}] ${k.dir}$ ${cmd}\n`);
    const r = await run(cmd, k.dir, { log });
    if (r.code !== 0) { results.push({ machine, ok: false, text: `make new failed: ${lastLine(r.output) || `exit ${r.code}`}` }); continue; }
    const dir = path.join(root, t.creates);
    let build = 'make';
    let p = await run(t.program, dir);
    if (p.code !== 0) {
      // the project's Makefile did not find the kit: tell it where (make reads DEV from the
      // environment as well as from the command line)
      p = await run(t.program, dir, { env: { DEV: k.dir } });
      build = `make DEV=${kits.shq(k.dir)}`;
      kitFolders.push(k.dir);
    }
    const line = lastLine(p.output);
    if (p.code !== 0 || !line) {
      results.push({ machine, ok: false, text: `${t.program} in ${t.creates} failed: ${line || `exit ${p.code}`}` });
      continue;
    }
    // real paths on both sides: make prints $(CURDIR), the real path - on macOS /var and /tmp are
    // links to /private/..., so ROOT as given would make '../../private/...' of it
    const program = path.relative(fs.realpathSync(root), path.resolve(fs.realpathSync(dir), line))
      .split(path.sep).join('/');
    machines[machine] = { dir: t.creates, build, program };
    // a machine that takes longer than the default until the program is up (C64: loading, Amiga: boot)
    if (Number.isInteger(t.shot_ms) && t.shot_ms > 0) machines[machine].shot = { ms: t.shot_ms };
    results.push({ machine, ok: true, text: build === 'make' ? program : `${program} (the kit is not next to the project: ${build})` });
  }
  return { results, machines, kitFolders };
}

// ---- add a machine to a project ------------------------------------------------------------
/**
 * The program name for machines added to a project: the one its machines have already (the
 * file name of a program without extension, like hello in platforms/c64/build/hello.prg), else
 * the project's name. Odd names (Quest's clients) give the name instead.
 */
function programName(data) {
  const names = Object.values((data && data.machines) || {})
    .map((m) => (m && typeof m.program === 'string' ? path.basename(m.program).replace(/\.[^.]*$/, '') : ''))
    .filter((n) => /^[a-z0-9]+$/.test(n));
  const count = {};
  for (const n of names) count[n] = (count[n] || 0) + 1;
  const ranked = Object.keys(count).sort((a, b) => count[b] - count[a]);
  // the most common name, if it is the only one that common (a tie says: no common name)
  if (ranked.length && (ranked.length === 1 || count[ranked[0]] > count[ranked[1]])) return ranked[0];
  return slug(data && data.name);
}

/** Why these kits cannot be added to the project in ROOT, or null. */
function refuseAdd(root, data, list) {
  const bad = badPath(root);
  if (bad) return bad;
  for (const k of list) {
    if (data.machines && data.machines[k.desc.machine]) return `${k.desc.machine} is in the project already`;
    const p = path.join(root, k.desc.template.creates);
    if (fs.existsSync(p)) return `${p} exists already`;
  }
  return null;
}

/**
 * A note for projects that were not made from the kits' templates: no core/ folder, so the
 * first kit's make new puts its hello program there. null when core/ is there.
 */
function coreNote(root) {
  return fs.existsSync(path.join(root, 'core')) ? null
    : `${root} has no core/ folder: the kits' make new writes one with their hello program, and the new machines build that, not your program, until you point their Makefiles at your sources.`;
}

/**
 * addMachines({ root, kits, run, log }) -> { results, machines, kitFolders, file }: make new for
 * each kit, then the new machines go into ROOT/retroworkbench.json (all else in it is kept; the
 * file is written again with two spaces) and kit folders into .vscode/settings.json.
 */
async function addMachines({ root, kits: list, run, log = () => {} }) {
  const file = path.join(root, project.FILE);
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`${file}: ${e.message}`); }
  const r = await makeMachines({ root, progName: programName(data), kits: list, run, log });
  if (starters.usesNetwork(root)) starters.networkCommands(root, r.machines);
  if (Object.keys(r.machines).length) {
    const fresh = JSON.parse(fs.readFileSync(file, 'utf8'));   // read again: it may have changed meanwhile
    fresh.machines = { ...(fresh.machines || {}), ...r.machines };
    writeProject(root, fresh, r.kitFolders);
  }
  return { ...r, file };
}

/**
 * Writes ROOT/retroworkbench.json, and the kit folders to search into ROOT/.vscode/settings.json
 * (retroWorkbench.kitFolders, added to what is there); returns the project file's path.
 */
function writeProject(root, data, kitFolders = []) {
  const file = path.join(root, project.FILE);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  if (kitFolders.length) {
    const sf = path.join(root, '.vscode', 'settings.json');
    let settings = {};
    if (fs.existsSync(sf)) {
      try { settings = JSON.parse(fs.readFileSync(sf, 'utf8')); } catch { throw new Error(`${sf} is no plain JSON: add retroWorkbench.kitFolders ${JSON.stringify(kitFolders)} by hand`); }
    }
    const old = Array.isArray(settings['retroWorkbench.kitFolders']) ? settings['retroWorkbench.kitFolders'] : [];
    settings['retroWorkbench.kitFolders'] = [...new Set([...old, ...kitFolders])];
    fs.mkdirSync(path.dirname(sf), { recursive: true });
    fs.writeFileSync(sf, JSON.stringify(settings, null, 2) + '\n');
  }
  return file;
}

module.exports = { FIRST_TESTS, slug, newKits, refuse, badPath, lastLine, create, writeProject, makeMachines, programName, refuseAdd, coreNote, addMachines };
