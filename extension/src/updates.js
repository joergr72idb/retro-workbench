// Is there a newer version of a kit or of the workbench, and how a kit gets there. A kit moves to
// its newest version tag (a tested set) and only when nothing of the user's own is in the way:
// changed files or own commits are never touched. No VS Code in here; git asks for nothing.
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { newestTag, setupScript, shq } = require('./getkits');

const WORKBENCH = 'https://github.com/joergr72idb/retro-workbench';
const ENV = { GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes' };
const DAY = 24 * 3600 * 1000;

const numbers = (v) => String(v || '').replace(/^v/, '').split('.').map(Number);
/** Is version a (v1.10, 0.1.20) newer than b? Numbers are compared as numbers; false when one is missing. */
function newer(a, b) {
  if (!/^v?\d+(\.\d+)*$/.test(a || '') || !/^v?\d+(\.\d+)*$/.test(b || '')) return false;
  const x = numbers(a), y = numbers(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** Is it time to look again? at: the last look in ms (0: never). A clock that was wrong does not stop it. */
function due(at, now = Date.now()) { return !at || at > now || now - at >= DAY; }

/**
 * local(dir, run) -> { tag: 'v1.10', ahead: 2 } the version a kit folder stands at (ahead: commits
 * after it), or { reason }: no clone (a ZIP), a copy inside another repository (devkits/ of a project), no version.
 */
async function local(dir, run) {
  const top = await run('git rev-parse --show-prefix', dir, { env: ENV });
  if (top.code !== 0) return { reason: 'not a git clone (a ZIP download?): Get kits makes one' };
  if (top.output.trim()) return { reason: 'a copy inside another repository: its owner updates it' };
  const d = await run("git describe --tags --match 'v[0-9]*'", dir, { env: ENV });
  const m = d.code === 0 && /^(v\d+(?:\.\d+)*)(?:-(\d+)-g[0-9a-f]+)?$/m.exec(d.output.trim());
  return m ? { tag: m[1], ahead: Number(m[2] || 0) } : { reason: 'no version tag' };
}

/** The newest version tag in the place the kit was cloned from, or null (no network, no origin). */
async function remote(dir, run, signal) {
  const r = await run('git ls-remote --tags --refs origin', dir, { env: ENV, signal });
  return r.code === 0 ? newestTag(r.output) : null;
}

/** The workbench's newest version without its v ("0.1.20"), or null. */
async function workbench(run, cwd, { url = `${WORKBENCH}.git`, signal } = {}) {
  const r = await run(`git ls-remote --tags --refs ${shq(url)}`, cwd, { env: ENV, signal });
  const t = r.code === 0 ? newestTag(r.output) : null;
  return t ? t.slice(1) : null;
}

/** What a tag's message says is new: the text after "New since ...:" up to the next empty line or the list of versions, on one line. */
function news(message) {
  const m = /^New since [^:\n]*:\s*([\s\S]*?)(?:\n\s*\n|$(?![\s\S]))/m.exec(String(message || ''));
  return m ? m[1].replace(/^(?:Tested |Built from these versions)[\s\S]*/m, '').replace(/\s*\n\s*/g, ' ').trim() : '';
}

/**
 * rebuild(messages, platform) -> what has to be built again after these versions: a list of the
 * setup script's parts (["fs-uae"]), [''] for the whole setup, [] for nothing. The tags say it:
 * "... has to be built again: tools/setup-linux.sh fs-uae (macOS: tools/setup-macos.sh fs-uae)".
 */
function rebuild(messages, platform = process.platform) {
  const sys = platform === 'darwin' ? 'macos' : 'linux';
  const parts = new Set();
  for (const m of messages) {
    const s = String(m || '').replace(/\s+/g, ' ').replace(/Nothing has to be built again/gi, '');
    if (!/\b(?:has|have) to be built again\b/i.test(s)) continue;
    const found = [...s.matchAll(new RegExp(`tools/setup-${sys}\\.sh(?: ([a-z0-9][a-z0-9-]*))?`, 'g'))];
    if (!found.length) parts.add('');
    for (const f of found) parts.add(['and', 'or', 'then', 'once', 'again'].includes(f[1]) ? '' : f[1] || '');
  }
  return parts.has('') ? [''] : [...parts];
}

/**
 * update(dir, run) -> { ok, from, to, news: [{ tag, text }], rebuild: [parts] } or { ok: false, reason }.
 * Fetches the tags and moves the kit to the newest one: a branch goes forward, a kit that stands
 * at a tag (Get kits makes it so) stands at the new one. opt/ and build/ are not in git and stay.
 */
async function update(dir, run, { log, platform } = {}) {
  const git = async (cmd) => { if (log) log(`$ git ${cmd}`); return run(`git ${cmd}`, dir, { env: ENV }); };
  const last = (r) => r.output.trim().split('\n').filter(Boolean).slice(-3).join(' ') || `git ended with ${r.code}`;
  const here = await local(dir, run);
  if (here.reason) return { ok: false, reason: here.reason };
  const st = await git('status --porcelain --untracked-files=no');
  if (st.code !== 0) return { ok: false, reason: last(st) };
  if (st.output.trim()) {
    const files = st.output.trim().split('\n').map((l) => l.trim().replace(/^\S+\s+/, ''));
    return { ok: false, reason: `you have changed ${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}: left as it is` };
  }
  const f = await git('fetch --quiet --tags origin');
  if (f.code !== 0) return { ok: false, reason: last(f) };
  const list = await git("for-each-ref refs/tags --format='%(refname:short)%1f%(contents)%1e'");
  const tags = list.output.split('\x1e').map((x) => x.replace(/^\n/, '').split('\x1f')).filter(([t, m]) => m !== undefined && /^v\d+(\.\d+)*$/.test(t));
  const to = tags.map(([t]) => t).reduce((a, b) => (newer(b, a) ? b : a), here.tag);
  if (to === here.tag) return { ok: true, from: here.tag, to, news: [], rebuild: [] };
  // a commit of the user's own would be lost from sight: only ever go forward
  if ((await git(`merge-base --is-ancestor HEAD ${to}`)).code !== 0) return { ok: false, reason: `it has commits that ${to} does not have: left as it is` };
  const branch = (await git('symbolic-ref --quiet HEAD')).code === 0;
  const r = await git(branch ? `merge --quiet --ff-only ${to}` : `-c advice.detachedHead=false checkout --quiet ${to}`);
  if (r.code !== 0) return { ok: false, reason: last(r) };
  const between = tags.filter(([t]) => newer(t, here.tag)).sort(([a], [b]) => (newer(a, b) ? -1 : 1));
  return { ok: true, from: here.tag, to, news: between.map(([tag, m]) => ({ tag, text: news(m) })), rebuild: rebuild(between.map(([, m]) => m), platform) };
}

/** The command that builds these parts again (rebuild's list), for setupShell: { command } or { reason }. */
function rebuildCommand(desc, dir, parts, platform) {
  const s = setupScript(desc, dir, platform);
  return s.reason ? s : { command: parts.map((p) => `${s.command}${p ? ` ${p}` : ''}`).join(' && ') };
}

/**
 * download(version, dir) -> the workbench's package of that version in dir, checked against the
 * release's SHA256SUMS. Throws when something is missing or wrong; nothing is left then.
 */
async function download(version, dir, { base = `${WORKBENCH}/releases/download`, get = fetch } = {}) {
  if (!/^\d+(\.\d+)*$/.test(version)) throw new Error(`no version: ${version}`);
  const name = `retro-workbench-${version}.vsix`;
  const load = async (f) => {
    const r = await get(`${base}/v${version}/${f}`);
    if (!r.ok) throw new Error(`${f}: the download answers ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  };
  const sums = (await load('SHA256SUMS')).toString('utf8');
  const want = (sums.split('\n').map((l) => l.trim().split(/\s+\*?/)).find(([, f]) => f === name) || [])[0];
  const data = await load(name);
  if (!want || crypto.createHash('sha256').update(data).digest('hex') !== want.toLowerCase()) throw new Error(`${name}: its checksum is not the release's`);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  fs.writeFileSync(file, data);
  return file;
}

module.exports = { WORKBENCH, newer, due, local, remote, workbench, news, rebuild, rebuildCommand, update, download };
