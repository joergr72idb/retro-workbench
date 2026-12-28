// A problem report: what a friend or the kit's author needs to help, in one zip - the versions, the kit's
// state, the last output, the last shot. Personal things are taken out. Nothing is sent. No VS Code in here.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const KEEP = 200 * 1024;

/** An output channel that also remembers its last 200 KB. */
function recorder(channel) {
  let text = '';
  const keep = (s) => { text += s; if (text.length > 2 * KEEP) text = text.slice(-KEEP); };
  return {
    append: (s) => { keep(s); channel.append(s); },
    appendLine: (s) => { keep(`${s}\n`); channel.appendLine(s); },
    show: (...a) => channel.show(...a),
    dispose: () => channel.dispose(),
    last: () => text.slice(-KEEP),
  };
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMMON = ['root', 'user', 'admin', 'ubuntu', 'debian', 'runner', 'home'];

/** Takes personal things out: the home folder, the login, computer and WLAN name, mail and network addresses, passwords. */
function clean(text, me = { home: os.homedir(), user: os.userInfo().username, host: os.hostname() }) {
  let t = String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[^\n]*\r(?!\n)/g, '').replace(/\r/g, '');
  if (me.home && me.home.length > 1) t = t.replace(new RegExp(`${esc(me.home)}(?![\\w-])`, 'g'), '~');
  t = t.replace(/(\/mnt\/[a-z]\/Users\/|[A-Za-z]:\\Users\\|\/Users\/|\/home\/)[^/\\\s'":]+/g, '$1<user>')
    .replace(/(:\/\/)[^/\s:@]+:[^/\s@]+@/g, '$1<login>@')
    .replace(/\b((?:password|passwd|passphrase|token|secret|api[_-]?key)["']?\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi, '$1<hidden>')
    .replace(/\b((?:B?SSID|psk)(?:\[\d+\])?["']?\s*[=:]?\s*)("[^"\n]*"|'[^'\n]*')/gi, '$1"<hidden>"').replace(/\b(B?SSID[ \t]*[=:])(?![ \t]*["'])([ \t]*)[^\n]+/gi, '$1$2<hidden>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<mail>')
    .replace(/(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w.]*\d)/g, (m, ...n) => (n[0] === '127' || m === '0.0.0.0' || n.slice(0, 4).some((x) => +x > 255) ? m : '<address>'));
  for (const [name, as] of [[me.user, '<user>'], [(me.host || '').split('.')[0], '<computer>']]) {
    if (name && name.length > 2 && !COMMON.includes(name.toLowerCase())) t = t.replace(new RegExp(`(?<![\\w-])${esc(name)}(?![\\w-])`, 'gi'), as);
  }
  return t;
}

/** The last lines of a text. */
function tail(text, lines) {
  const l = String(text).trimEnd().split('\n');
  return (l.length > lines ? [`... (${l.length - lines} lines before)`, ...l.slice(-lines)] : l).join('\n');
}

/** The newest logs of a kit, setup or emulator (build/logs/*.log): [{ name, when, text }]. */
function logs(dir, count = 2, lines = 60) {
  const d = path.join(dir, 'build', 'logs');
  let names;
  try { names = fs.readdirSync(d).filter((f) => f.endsWith('.log')); } catch { return []; }
  return names.map((name) => ({ name, at: fs.statSync(path.join(d, name)) })).filter((f) => f.at.isFile() && f.at.size)
    .sort((a, b) => b.at.mtimeMs - a.at.mtimeMs).slice(0, count)
    .map((f) => {
      const size = Math.min(f.at.size, 64 * 1024), b = Buffer.alloc(size), fd = fs.openSync(path.join(d, f.name), 'r');
      try { fs.readSync(fd, b, 0, size, f.at.size - size); } finally { fs.closeSync(fd); }
      return { name: f.name, when: f.at.mtime.toLocaleString(), text: tail(b.toString('utf8'), lines) };
    });
}

/** The computer: [[what, value]]. */
function computer() {
  let name = `${os.type()} ${os.release()}`;
  try { name = `${/^PRETTY_NAME="?([^"\n]*)/m.exec(fs.readFileSync('/etc/os-release', 'utf8'))[1]} (${name})`; } catch { if (os.type() === 'Darwin') name = `macOS (${name})`; }
  const rows = [['System', `${name}, ${os.arch()}${/microsoft/i.test(os.release()) ? ', WSL' : ''}`],
    ['Processors, memory', `${os.cpus().length}, ${Math.round(os.totalmem() / 2 ** 30)} GB`]];
  return rows;
}

const fence = (text) => { const f = '`'.repeat(Math.max(3, ...(String(text).match(/`+/g) || []).map((x) => x.length + 1))); return `${f}text\n${text}\n${f}`; };

/**
 * The report as Markdown. r: { what, when, rows: [[what, value]], kits: [{ name, machine, state, versions, notes }],
 * check, logs, project, shots: [{ name, detail, text, picture }], output }.
 */
function markdown(r) {
  const p = [`# Retro Workbench: a problem report`, '', '## What happened', '', r.what || '(please write it here: what you did, what you expected, what came instead)', '', `Written ${r.when}. Personal names, folders and addresses were taken out - look it over before you pass it on.`, '',
    '## Computer', '', ...r.rows.map(([a, b]) => `- ${a}: ${b}`), '', '## Kits', ''];
  if (!r.kits.length) p.push('None found.', '');
  for (const k of r.kits) p.push(`- **${k.name}** (${k.machine}): ${k.state}${k.versions ? ` - ${k.versions}` : ''}`, ...(k.notes || []).map((n) => `  - note: ${n}`));
  if (r.kits.length) p.push('');
  if (r.check) p.push(`## ${r.check.title}`, '', fence(r.check.text), '');
  for (const l of r.logs || []) p.push(`## Log ${l.name} (${l.when}), its end`, '', fence(l.text), '');
  for (const s of r.shots || []) p.push(`## Last shot: ${s.name}`, '', `${s.detail}${s.picture ? ` - picture: ${s.picture}` : ''}`, '', ...(s.text ? [fence(s.text), ''] : []));
  if (r.project) p.push('## Project file', '', fence(r.project), '');
  p.push('## Last output', '', r.output ? fence(r.output) : 'None.', '');
  return p.join('\n');
}

let table = null;
function crc32(b) {
  table = table || Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xFFFFFFFF;
  for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** A zip of [{ name, data }]. */
function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], dir = [];
  let at = 0;
  for (const f of files) {
    const data = Buffer.from(f.data), packed = zlib.deflateRawSync(data), name = Buffer.from(f.name, 'utf8');
    const h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(0x0800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(time, 6); h.writeUInt16LE(date, 8);
    h.writeUInt32LE(crc32(data), 10); h.writeUInt32LE(packed.length, 14); h.writeUInt32LE(data.length, 18); h.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), h, name, packed);
    const e = Buffer.alloc(14); e.writeUInt32LE(at, 10);
    dir.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, e, name);
    at += 30 + name.length + packed.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4); end.writeUInt16LE(files.length, 6); end.writeUInt32LE(d.length, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, d, Buffer.from('PK\x05\x06', 'latin1'), end]);
}

/** Packs a report's folder (report.md first) into folder.zip; its path. */
function pack(dir) {
  const names = fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort((a, b) => (b === 'report.md') - (a === 'report.md') || a.localeCompare(b));
  const to = `${dir}.zip`;
  fs.writeFileSync(to, zip(names.map((n) => ({ name: `${path.basename(dir)}/${n}`, data: fs.readFileSync(path.join(dir, n)) }))));
  return to;
}

module.exports = { recorder, clean, tail, logs, computer, markdown, zip, pack };
