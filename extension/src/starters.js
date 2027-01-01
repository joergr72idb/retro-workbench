// New project with a server: a small server in Python (server/) and a program for it (core/), instead of the kits' hello
// program. The files are in templates/server/: common/ for all kinds, and a folder per kind. No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const project = require('./project');

const DIR = path.join(__dirname, '..', 'templates', 'server');
const TEMPLATE_PORT = '6580';             // in common/core/server.h

// Another port for each kind, so that two projects do not meet the wrong server. The tests start when the program is up; the
// time after the keys is long, because the program asks the server over an emulated network, on the ST over a serial line;
// on the QL about 11 s of it go to the commands that its shot types first to load the driver.
const KINDS = [
  { id: 'highscore', label: 'High score list', detail: 'the best scores of all machines, on a server and as a web page',
    port: 6580, name: 'High score server',
    // the server does not keep the name TST
    tests: [{ name: 'gets a place in the list', keys: 'type TST\\nALALAL', ms: 20000, expect: ['/PLACE [0-9]+/', 'TIME IS UP, TST'] }] },
  { id: 'chat', label: 'Chat', detail: 'everybody reads what the others type, in the browser too',
    port: 6581, name: 'Chat server',
    tests: [{ name: 'says something', keys: 'type TST\\n; wait 5000ms; type HELLO\\n', ms: 20000, expect: ['TST: HELLO'], not: ['NO ANSWER'] }] },
  { id: 'turns', label: 'Turn-based game for two', detail: 'three in a row: the server knows the rules, the players take turns',
    port: 6582, name: 'Game server',
    // the C64 draws the | as a sign of its own, the QL's text has no blanks beside it; against whom depends on who waits; without another player it says WAITING
    tests: [{ name: 'gets a seat', keys: 'type TST\\n', ms: 20000, expect: ['AGAINST', '/1 ?. ?2 ?. ?3/', '/WAITING|TURN|LEFT/'] }] },
];

// how long a machine with a "netdisk" (networkCommands) needs until the program is up: the driver or STinG loads first
const NETDISK_MS = 20000;

const kind = (id) => KINDS.find((k) => k.id === id) || null;

/** Why ROOT cannot take a server project, or null: nobody's program may be overwritten. */
function refuse(root) {
  for (const d of ['core', 'server'])
    if (fs.existsSync(path.join(root, d))) return `${path.join(root, d)} exists already: a project with a server needs a folder without it`;
  return null;
}

/**
 * Puts the files of kind ID into ROOT (after the kits' make new: its main.c replaces theirs) and returns what goes into
 * retroworkbench.json: { server, tests }.
 */
function write(root, id) {
  const k = kind(id);
  if (!k) throw new Error(`no server of the kind ${id}`);
  for (const from of ['common', id]) fs.cpSync(path.join(DIR, from), root, { recursive: true, filter: (f) => path.basename(f) !== '__pycache__' });
  const h = path.join(root, 'core', 'server.h');
  fs.writeFileSync(h, fs.readFileSync(h, 'utf8').split(TEMPLATE_PORT).join(String(k.port)));
  fs.writeFileSync(path.join(root, 'server', '.gitignore'), '__pycache__/\nscores.json\n');
  return { server: { command: `python3 server/${id}.py`, port: k.port, name: k.name }, tests: k.tests };
}

/** Does the program in ROOT/core use the network (rp_net.h)? The Makefiles look for the same line. */
function usesNetwork(root) {
  const core = path.join(root, 'core');
  let files = [];
  try { files = fs.readdirSync(core).filter((f) => f.endsWith('.c') && f !== 'rp_net.c'); } catch { /* no core/ */ }
  return files.some((f) => /^[ \t]*#[ \t]*include[ \t]*"rp_net\.h"/m.test(fs.readFileSync(path.join(core, f), 'utf8')));
}

/**
 * Machines whose emulator needs something beside it for the network (Atari ST: a serial bridge, QL: a driver, TI-99/4A: the TIPI) have it in
 * their project Makefile's run and shot, not in the kit's: DATA gets these commands. A Makefile of that sort is known by
 * its target "netdisk". Changes DATA.machines[...] and returns the machines.
 */
function networkCommands(root, machines) {
  const changed = [];
  for (const [name, m] of Object.entries(machines)) {
    let mk = '';
    try { mk = fs.readFileSync(path.join(root, m.dir, 'Makefile'), 'utf8'); } catch { continue; }
    if (!/^shot:.*\bnetdisk\b/m.test(mk) || !/^run:.*\bnetdisk\b/m.test(mk)) continue;
    m.run = m.run || `${m.build} run`;
    m.shot = { ms: NETDISK_MS, ...(m.shot || {}), command: (m.shot || {}).command || `${m.build} shot SHOT_MS={ms} KEYS={keys}` };
    changed.push(name);
  }
  return changed;
}

module.exports = { KINDS, kind, refuse, write, usesNetwork, networkCommands, FILE: project.FILE };
