// Get kits: the known kits (a catalogue), cloning the chosen ones next to each other, and the
// setup script that makes a kit ready. No VS Code in here.
//
// A kit is set up by its own script (tools/setup-linux.sh, setup-macos.sh): it builds the tools into
// the kit's opt/ and never uses sudo - a missing system package is printed as an apt line, the
// script stops, and the user runs that line in their own terminal. So the workbench runs it in a
// terminal the user sees, and checks the kit again afterwards.
'use strict';
const fs = require('fs');
const path = require('path');

const BASE = 'https://github.com/joergr72idb/';

/** The public kits: machine (as in retrokit.json), name, folder = repository name. */
const CATALOG = [
  { machine: 'atari-xl', name: 'Atari XL/XE with FujiNet', folder: 'development-kit-atari-xl-and-fujinet' },
  { machine: 'c64', name: 'Commodore 64 with FujiNet', folder: 'development-kit-c64-and-fujinet' },
  { machine: 'apple2', name: 'Apple II with FujiNet', folder: 'development-kit-apple2-and-fujinet' },
  { machine: 'cpc', name: 'Amstrad/Schneider CPC with M4', folder: 'development-kit-cpc-and-m4' },
  { machine: 'atari-st', name: 'Atari ST with STinG', folder: 'development-kit-atari-st-and-sting' },
  { machine: 'amiga', name: 'Commodore Amiga with FujiNet', folder: 'development-kit-amiga-and-fujinet' },
  { machine: 'pc', name: 'IBM PC/AT with FujiNet', folder: 'development-kit-pc-and-fujinet' },
  { machine: 'ql', name: 'Sinclair QL', folder: 'development-kit-ql-and-fujinet' },
  { machine: 'zx-spectrum', name: 'ZX Spectrum with Spectranet', folder: 'development-kit-zx-spectrum-and-spectranet' },
  { machine: 'ti99-4a', name: 'TI-99/4A with TIPI', folder: 'development-kit-ti99-4a-and-tipi' },
].map((e) => ({ ...e, url: `${BASE}${e.folder}.git` }));

/**
 * plan(catalog, foundKits, dir) -> [{ ...entry, have: kit dir | null, target, blocked: reason | null }]
 * have: a kit for that machine is found already; blocked: the target folder exists but is no kit.
 */
function plan(catalog, foundKits, dir) {
  return catalog.map((e) => {
    const kit = foundKits.find((k) => k.desc.machine === e.machine);
    const target = path.join(dir, e.folder);
    let blocked = null;
    if (!kit && fs.existsSync(target))
      blocked = fs.existsSync(path.join(target, 'retrokit.json')) ? `${target} is there but not among the kit folders` : `${target} exists and is no kit`;
    return { ...e, have: kit ? kit.dir : null, target, blocked };
  });
}

/**
 * The newest version tag in `git ls-remote --tags --refs` output: v1.0, v1.2, v1.10 -> 'v1.10'
 * (numbers compared as numbers), or null when there is none. A tag is a tested set: the kit's
 * setup pins every tool, the tag's message lists them (make versions).
 */
function newestTag(lsRemote) {
  const tags = String(lsRemote || '').split('\n').map((l) => (l.match(/\trefs\/tags\/(v\d+(?:\.\d+)*)$/) || [])[1]).filter(Boolean);
  const key = (t) => t.slice(1).split('.').map(Number);
  tags.sort((a, b) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return 0;
  });
  return tags[0] || null;
}

/**
 * clone({ entries, run, log, signal }) -> [{ machine, target, ok, tag, output }], one after
 * another: each kit at its newest version tag (a tested set), a kit without tags at its default
 * branch. git asks for nothing: GIT_TERMINAL_PROMPT=0, a private or wrong URL fails instead of
 * waiting.
 */
async function clone({ entries, run, log, signal }) {
  const results = [];
  const env = { GIT_TERMINAL_PROMPT: '0' };
  for (const e of entries) {
    if (signal && signal.aborted) break;
    fs.mkdirSync(path.dirname(e.target), { recursive: true });
    const ls = await run(`git ls-remote --tags --refs ${shq(e.url)}`, path.dirname(e.target), { env, signal });
    const tag = ls.code === 0 ? newestTag(ls.output) : null;
    // clone, then check out the tag: `clone --branch` on an annotated tag warns "... is not a
    // commit" and explains detached HEAD at length - noise for a normal, good clone
    const cmd = `git clone --quiet ${shq(e.url)} ${shq(e.target)}` +
      (tag ? ` && git -C ${shq(e.target)} -c advice.detachedHead=false checkout --quiet ${shq(tag)}` : '');
    if (log) log(`$ ${cmd}`);
    const r = await run(cmd, path.dirname(e.target), { env, signal });
    const ok = r.code === 0 && fs.existsSync(path.join(e.target, 'retrokit.json'));
    if (log) log(ok ? `  ${e.machine}: ${e.target} (${tag || 'no tag yet: the newest state'})` : `  ${e.machine}: failed\n${r.output.trim()}`);
    results.push({ machine: e.machine, target: e.target, ok, tag, output: r.output });
  }
  return results;
}

function shq(s) { return `'${String(s).replace(/'/g, "'\\''")}'`; }

/**
 * folderProblem(dir, { mustExist }) -> a reason, or null when kits can live (and build) there.
 * Quotes, shell characters or spaces in a path break the kits' Makefiles (cc65 writes the path
 * into its assembler files): a pasted shell line in the kit folders setting once made folders
 * like my-first-project"exec "/... and every setup there failed.
 */
function folderProblem(dir, { mustExist = true } = {}) {
  const s = String(dir || '');
  if (!s.trim()) return 'no folder given';
  if (!path.isAbsolute(s)) return `${s} is not a full path`;
  const bad = s.match(/["'`$;&|<>*?\\\s\x00-\x1f]/);
  if (bad) return `${s} contains ${/\s/.test(bad[0]) ? 'a space' : `the character ${bad[0]}`}, which the kits' builds cannot handle (use a folder without quotes, shell characters or spaces)`;
  if (mustExist && !(fs.existsSync(s) && fs.statSync(s).isDirectory())) return `${s} is no existing folder`;
  return null;
}

/**
 * setupScript(desc, kitDir, platform) -> { script, command } or { reason }
 * The kit's setup script for this system (setup.linux / setup.macos in retrokit.json).
 */
function setupScript(desc, kitDir, platform = process.platform) {
  const key = platform === 'darwin' ? 'macos' : platform === 'linux' ? 'linux' : null;
  if (!key) return { reason: `${desc.name}: no setup for ${platform} (Linux and macOS only; on Windows use WSL2)` };
  const rel = desc.setup && desc.setup[key];
  if (!rel) return { reason: `${desc.name}: the kit has no setup for ${key === 'macos' ? 'macOS' : 'Linux'} yet` };
  const bad = folderProblem(kitDir);
  if (bad) return { reason: `${desc.name}: ${bad}` };
  const script = path.join(kitDir, rel);
  if (!fs.existsSync(script)) return { reason: `${desc.name}: ${rel} is missing in ${kitDir}` };
  // through sh or bash as its first line says, so a lost exec bit does not matter
  const first = fs.readFileSync(script, 'utf8').split('\n')[0];
  const shell = /bash/.test(first) ? 'bash' : 'sh';
  return { script, command: `${shell} ${shq(rel)}` };
}

/**
 * setupShell(items) -> one sh script that runs the kits' setups one after another (they compile a
 * lot: side by side they would fight for the CPU), each in its kit folder, and says how each
 * ended. items: [{ name, dir, command }] from setupScript. The terminal stays open at the end, so
 * an apt line the script printed can be read and copied.
 */
function setupShell(items) {
  const lines = ['failed=""'];
  for (const it of items) {
    lines.push(`echo; echo "== ${it.name.replace(/["$`\\]/g, '')}: ${it.command.replace(/["$`\\]/g, '')} in ${it.dir.replace(/["$`\\]/g, '')}"`);
    lines.push(`( cd ${shq(it.dir)} && ${it.command} ) || failed="$failed\n  ${it.name.replace(/["$`\\]/g, '')} (exit $?)"`);
  }
  lines.push('echo');
  lines.push('if [ -n "$failed" ]; then printf "== setup stopped for:$failed\n   a missing package is printed above as an apt line: run it in your own terminal, then Set up again\n"; else echo "== setup done"; fi');
  lines.push('printf "Press Enter to close this terminal (the workbench then checks the kits again) "; read _');
  return lines.join('\n');
}

module.exports = { newestTag, CATALOG, plan, clone, setupScript, setupShell, shq, folderProblem };
