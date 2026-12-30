// The project file retroworkbench.json: which machines the project targets, and per machine where
// it is built and which file the kit gets as PROGRAM. No VS Code in here.
//
// {
//   "retroworkbench": "0.1",
//   "name": "My game",
//   "shot": { "ms": 8000, "keys": "" },              defaults for every machine
//   "machines": {
//     "c64": { "dir": "clients/c64", "build": "make", "program": "clients/c64/game.prg",
//              "map": "clients/c64/build/game.map",     optional: the linker map for the RAM check
//              "shot": { "ms": 12000, "keys": "wait 3000ms; key SPACE" } },
//     "ql":  { "dir": "clients/ql", "program": "clients/ql/build/ql/game",
//              "shot": { "command": "make shot SHOT_MS={ms} KEYS={keys}", "outputs": ["build/shot.png"] } }
//   },
//   "compare": { "reference": "c64", "ignore": ["\\+ FUJINET$"] }   optional: shot.txt vs the reference
//   "disk": true                    optional: a disk image after every good build (also per machine:
//                                   true, false, or the image's path)
//   "good": { "dir": "test/good", "ignore": ["^TIME "] }   optional: where the shots kept as good
//                                   are (default .retroworkbench/good, out of git), and text lines
//                                   the comparison with them leaves out (a clock, a counter)
//   "tests": [{ "name": "counts keys", "keys": "type AB", "expect": ["**"] }]   optional: keys and the text
//                                   that has to be on the screen then (tests.js; Verify runs them)
//   "server": { "command": "python3 server/game.py", "port": 6540 }   optional: the server the clients
//                                   talk to (server.js: start, stop, log; Verify starts it)
// }
//
// run: the project's own command for Run instead of the kit's, in dir (for the same reason as shot.command).
// shot.command: the project's own shot instead of the kit's (a client that needs a bridge or a
// driver around the emulator), run in dir with the kit's placeholders; shot.outputs: what it
// writes, relative to dir (default build/shot.png and build/shot.txt).
'use strict';
const fs = require('fs');
const compare = require('./compare');
const path = require('path');
const server = require('./server');
const tests = require('./tests');

const FILE = 'retroworkbench.json';
const DEFAULT_SHOT_MS = 8000;

/** Reads ROOT/retroworkbench.json: { root, file, name, machines: [...], problems } or null. */
function readProject(root) {
  const file = path.join(root, FILE);
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const project = { root, file, name: path.basename(root), machines: [], problems: [], server: null, tests: [] };
  let data;
  try { data = JSON.parse(text); } catch (e) {
    project.problems.push(`${FILE} is no valid JSON: ${e.message}`);
    return project;
  }
  if (typeof data.name === 'string') project.name = data.name;
  const shot = data.shot || {};
  if (data.disk !== undefined && typeof data.disk !== 'boolean') project.problems.push('disk must be true or false (per machine also a path)');
  for (const [machine, m] of Object.entries(data.machines || {})) {
    if (!m || typeof m !== 'object') { project.problems.push(`machines.${machine} is not an object`); continue; }
    if (typeof m.program !== 'string' || !m.program) {
      project.problems.push(`machines.${machine}: no "program"`);
      continue;
    }
    const ms = (m.shot || {}).ms ?? shot.ms ?? DEFAULT_SHOT_MS;
    if (!Number.isInteger(ms) || ms <= 0) project.problems.push(`machines.${machine}: shot ms must be a positive whole number`);
    const own = (m.shot || {}).command;
    if (own !== undefined && (typeof own !== 'string' || !own)) project.problems.push(`machines.${machine}: shot command must be a command line`);
    if (m.run !== undefined && (typeof m.run !== 'string' || !m.run)) project.problems.push(`machines.${machine}: run must be a command line`);
    if (m.map !== undefined && (typeof m.map !== 'string' || !m.map)) project.problems.push(`machines.${machine}: map must be a path`);
    const outputs = (m.shot || {}).outputs;
    if (outputs !== undefined && !(Array.isArray(outputs) && outputs.every((o) => typeof o === 'string')))
      project.problems.push(`machines.${machine}: shot outputs must be a list of paths`);
    project.machines.push({
      machine,
      dir: path.resolve(root, m.dir || '.'),
      build: typeof m.build === 'string' ? m.build : (m.build === null ? null : 'make'),
      program: path.resolve(root, m.program),
      run: typeof m.run === 'string' && m.run ? m.run : null,
      map: typeof m.map === 'string' && m.map ? path.resolve(root, m.map) : null,
      disk: diskOf(m.disk, data.disk, root, machine, project.problems),
      shot: {
        ms, keys: (m.shot || {}).keys ?? shot.keys ?? '',
        command: typeof own === 'string' && own ? own : null,
        outputs: Array.isArray(outputs) ? outputs : ['build/shot.png', 'build/shot.txt'],
      },
    });
  }
  project.problems.push(...compare.validate(data.compare, project.machines.map((m) => m.machine)));
  const ts = tests.parse(data.tests, project.machines.map((m) => m.machine));
  project.tests = ts.tests;
  project.problems.push(...ts.problems);
  const srv = server.parse(data.server, root);
  project.server = srv.server;
  project.problems.push(...srv.problems);
  project.good = { dir: null, ignore: [] };
  if (data.good !== undefined) {
    const g = data.good;
    if (!g || typeof g !== 'object' || Array.isArray(g)) project.problems.push('good must be an object: { "dir": ..., "ignore": [...] }');
    else {
      if (g.dir !== undefined && (typeof g.dir !== 'string' || !g.dir)) project.problems.push('good.dir must be a path');
      else if (g.dir) project.good.dir = path.resolve(root, g.dir);
      if (g.ignore !== undefined && !(Array.isArray(g.ignore) && g.ignore.every((x) => typeof x === 'string'))) project.problems.push('good.ignore must be a list of regular expressions');
      else for (const x of g.ignore || []) {
        try { new RegExp(x); project.good.ignore.push(x); } catch { project.problems.push(`good.ignore: ${x} is no regular expression`); }
      }
    }
  }
  project.compare = data.compare && typeof data.compare.reference === 'string'
    ? { reference: data.compare.reference, ignore: Array.isArray(data.compare.ignore) ? data.compare.ignore.filter((s) => { try { new RegExp(s); return true; } catch { return false; } }) : [] }
    : null;
  return project;
}

/** A machine's disk image setting: null (off), true (beside the program) or an absolute path. */
function diskOf(own, all, root, machine, problems) {
  const v = own !== undefined ? own : all;
  if (v === undefined || v === false) return null;
  if (v === true) return true;
  if (typeof v === 'string' && v) return path.resolve(root, v);
  if (own !== undefined) problems.push(`machines.${machine}: disk must be true, false or a path`);
  return null;
}

/** Where a target's disk image goes: its own path, or beside the program with the kit's extension. */
function diskPath(target, extension) {
  if (!target || !target.disk) return null;
  if (target.disk !== true) return target.disk;
  const p = target.program, ext = path.extname(p);
  // a program that is an image already (a .po, a .tap) keeps its name: the kit copies it
  return ext.toLowerCase() === extension.toLowerCase() ? p : (ext ? p.slice(0, -ext.length) : p) + extension;
}

/**
 * The machines of the project next to the installed kits: each project machine with its kit (or
 * kit: null when none is installed), and the kits the project does not target yet.
 */
function match(project, kits) {
  const byMachine = new Map(kits.map((k) => [k.desc.machine, k]));
  const targets = (project ? project.machines : []).map((m) => ({ ...m, kit: byMachine.get(m.machine) || null }));
  const used = new Set(targets.map((t) => t.machine));
  return { targets, otherKits: kits.filter((k) => !used.has(k.desc.machine)) };
}

module.exports = { FILE, DEFAULT_SHOT_MS, readProject, match, diskPath };
