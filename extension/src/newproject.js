// New project: the kits' own `make new` (retrokit.json commands.new) writes the folders, the
// workbench only calls it and then writes retroworkbench.json. The kits work without the
// workbench (CONCEPT.md section 7): nothing here knows how a machine's template looks.
// No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const kits = require('./kits');
const project = require('./project');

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
 * create({ root, name, kits, run, log }) -> { data, results: [{ machine, ok, text }], kitFolders }
 * data is the retroworkbench.json content (machines that failed are left out), not written yet;
 * kitFolders the kits the project's Makefiles did not find (the workbench would not find them
 * from the project's window either: writeProject puts them into its settings).
 */
async function create({ root, name, kits: list, run, log = () => {} }) {
  const results = [], machines = {}, kitFolders = [];
  const progName = slug(name);
  fs.mkdirSync(root, { recursive: true });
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
    const program = path.relative(root, path.resolve(dir, line)).split(path.sep).join('/');
    machines[machine] = { dir: t.creates, build, program };
    results.push({ machine, ok: true, text: build === 'make' ? program : `${program} (the kit is not next to the project: ${build})` });
  }
  const data = { retroworkbench: '0.1', name, shot: { ms: project.DEFAULT_SHOT_MS, keys: '' }, machines };
  return { data, results, kitFolders };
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

module.exports = { slug, newKits, refuse, badPath, lastLine, create, writeProject };
