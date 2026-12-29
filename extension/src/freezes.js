// Frozen machines of the Investigator: per machine a folder with ID.<state> (written by the kit's server) and ID.json
// (name, time, the program's fingerprint, the changes that were made then). No VS Code in here.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const good = (id) => /^[0-9]{8}-[0-9]{6}(-[0-9]+)?$/.test(String(id));
const files = (dir, id) => {
  if (!good(id)) throw new Error('no such freeze');
  return { state: path.join(dir, `${id}.state`), about: path.join(dir, `${id}.json`) };
};

/** A program's fingerprint, or null when there is no file. */
function fingerprint(file) {
  try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 16); } catch { return null; }
}

/** A new, free id for the time: 20261229-184210, with -2, -3 ... within one second. */
function newId(dir, date = new Date()) {
  const p = (n, w = 2) => String(n).padStart(w, '0');
  const id = `${p(date.getFullYear(), 4)}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  for (let i = 1; ; i++) { const x = i === 1 ? id : `${id}-${i}`; if (!fs.existsSync(files(dir, x).state)) return x; }
}

/** After the state is written: keeps what belongs to it. */
function keep(dir, id, { name, program, changes }) {
  fs.writeFileSync(files(dir, id).about, `${JSON.stringify({ name: String(name || '').trim().slice(0, 60), program, changes }, null, 1)}\n`);
}

/** One freeze, or an error when a file of it is missing or unreadable. */
function get(dir, id) {
  const f = files(dir, id);
  if (!fs.existsSync(f.state)) throw new Error('that freeze is gone');
  const about = JSON.parse(fs.readFileSync(f.about, 'utf8'));
  return { id, state: f.state, name: about.name || '', program: about.program || null, changes: Array.isArray(about.changes) ? about.changes : [] };
}

/** All whole ones, newest first: [{ id, name, when }]. */
function list(dir) {
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const n of names.filter((x) => x.endsWith('.json')).map((x) => x.slice(0, -5)).filter(good)) {
    try { const f = get(dir, n); out.push({ id: n, name: f.name, when: `${n.slice(0, 4)}-${n.slice(4, 6)}-${n.slice(6, 8)} ${n.slice(9, 11)}:${n.slice(11, 13)}:${n.slice(13, 15)}` }); } catch { /* half a freeze */ }
  }
  const key = (x) => { const [d, t, n] = x.id.split('-'); return `${d}${t}${String(n || 1).padStart(6, '0')}`; };
  return out.sort((a, b) => (key(a) < key(b) ? 1 : -1));
}

function remove(dir, id) {
  const f = files(dir, id);
  for (const x of [f.state, f.about]) fs.rmSync(x, { force: true });
}

module.exports = { files, fingerprint, newId, keep, get, list, remove };
