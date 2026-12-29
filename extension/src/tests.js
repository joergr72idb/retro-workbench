// The project's tests (retroworkbench.json "tests"): press keys, then look for text on the screen.
// No VS Code in here.
//
//   "tests": [
//     { "name": "says hello", "expect": ["PRESS KEYS"] },
//     { "name": "counts keys", "keys": "type AB", "expect": ["**"], "not": ["ERROR"], "machines": ["c64"] }
//   ]
//
// A test begins where the machine's shot stands: after its shot ms, with its shot keys pressed. So one
// test fits all machines, whatever their boot takes. Without keys (and ms) the shot itself is looked at;
// with keys the program is started again: wait until the shot's time, the test's keys, ms (default 1500)
// for the program to answer. expect and not are texts, or /regular expressions/; the screen's text counts
// without case and with every run of blanks and line ends as one blank (32, 40 and 80 columns break lines
// at different places).
'use strict';

const AFTER_MS = 1500;
const WORDS = /^(wait|type|key|joy|joy1|enter|down|up)\b/i;

const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const isRegex = (s) => s.length > 2 && s.startsWith('/') && s.endsWith('/');

/** parse(data.tests, machines) -> { tests: [{ name, keys, ms, expect, not, machines, index }], problems } */
function parse(data, machines) {
  const tests = [], problems = [];
  if (data === undefined) return { tests, problems };
  if (!Array.isArray(data)) return { tests, problems: ['tests must be a list: [{ "name": ..., "keys": ..., "expect": [...] }]'] };
  const names = new Set();
  data.forEach((t, i) => {
    if (!t || typeof t !== 'object' || Array.isArray(t)) { problems.push(`tests: number ${i + 1} is not an object`); return; }
    const name = typeof t.name === 'string' && t.name.trim() ? t.name.trim() : '';
    const p = [], at = `test ${name ? JSON.stringify(name) : i + 1}`;
    if (!name) p.push(`${at}: no "name"`);
    else if (names.has(name)) p.push(`${at}: the name is there twice`);
    names.add(name);
    const known = ['name', 'keys', 'ms', 'expect', 'not', 'machines'];
    for (const k of Object.keys(t)) if (!known.includes(k)) p.push(`${at}: unknown field ${JSON.stringify(k)} (there are ${known.join(', ')})`);
    if (t.keys !== undefined && (typeof t.keys !== 'string' || !t.keys.trim() || !WORDS.test(t.keys.trim())))
      p.push(`${at}: keys must be a key script, like "type AB; wait 500ms; key RETURN"`);
    if (t.ms !== undefined && !(Number.isInteger(t.ms) && t.ms > 0)) p.push(`${at}: ms must be a positive whole number`);
    const expect = list(t.expect), not = list(t.not);
    for (const [field, texts] of [['expect', expect], ['not', not]]) {
      for (const s of texts) {
        if (typeof s !== 'string' || !s.trim()) p.push(`${at}: ${field} must be texts`);
        else if (isRegex(s)) try { new RegExp(s.slice(1, -1), 'i'); } catch (e) { p.push(`${at}: ${s} is no regular expression (${e.message})`); }
      }
    }
    if (!expect.length && !not.length) p.push(`${at}: nothing to look for ("expect" or "not")`);
    if (t.machines !== undefined && !(Array.isArray(t.machines) && t.machines.length && t.machines.every((m) => machines.includes(m))))
      p.push(`${at}: machines must be some of the project's (${machines.join(', ')})`);
    problems.push(...p);
    if (!p.length) tests.push({ name, keys: (t.keys || '').trim(), ms: t.ms ?? null, expect, not, machines: t.machines || null, index: i });
  });
  return { tests, problems };
}

/** The tests of one machine. */
const forMachine = (tests, machine) => (tests || []).filter((t) => !t.machines || t.machines.includes(machine));

/** How long a key script takes, about: its waits, and a guess for the keys (generous: too long only waits). */
function duration(script) {
  let ms = 0;
  for (const part of String(script || '').split(';').map((s) => s.trim()).filter(Boolean)) {
    const word = part.split(/\s+/)[0].toLowerCase(), given = part.match(/\b(\d+)ms\b/);
    if (word === 'type') ms += 120 * part.slice(4).trim().length;
    else if (given) ms += Number(given[1]) + (word === 'wait' ? 0 : 100);
    else if (word === 'wait') ms += 20 * (parseInt(part.slice(4), 10) || 0);      // frames
    else ms += 200;
  }
  return ms;
}

/**
 * plan(shot, test, keysAdd) -> null (the machine's shot is what the test looks at), { ms, keys } for a run of
 * its own, or { error }. shot: the machine's { ms, keys }. keysAdd: this kit's shot ms does not contain the
 * key script (retrokit.json shot.shot_ms.keys_add): the script waits already, so nearly nothing is added.
 */
function plan(shot, test, keysAdd = false) {
  if (!test.keys && !test.ms) return null;
  const before = String(shot.keys || '').trim().replace(/;\s*$/, '');
  if (before && !WORDS.test(before)) return { error: `the machine's shot keys (${before}) are no key script: write them as "type ..."` };
  const after = test.ms ?? AFTER_MS, rest = Math.max(0, shot.ms - duration(before));
  const own = test.keys.replace(/;\s*$/, '');
  const keys = [before, rest ? `wait ${rest}ms` : '', own, `wait ${after}ms`].filter(Boolean).join('; ');
  // half a second more: the kits round to frames, and some refuse a script longer than the shot
  const ms = Math.max(shot.ms, duration(before)) + duration(own) + after + 500;
  return { ms: keysAdd ? 100 : ms, keys };
}

/** A screen's text the way the tests read it. */
const flat = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** check(test, screenText) -> { ok, text, missing: [texts], unwanted: [texts] } */
function check(test, screen) {
  if (screen == null) return { ok: false, text: 'no text screen to look at', missing: [], unwanted: [] };
  const s = flat(screen), up = s.toUpperCase();
  const has = (t) => (isRegex(t) ? new RegExp(t.slice(1, -1), 'i').test(s) : up.includes(flat(t).toUpperCase()));
  const missing = test.expect.filter((t) => !has(t)), unwanted = test.not.filter(has);
  const say = [
    ...missing.map((t) => `not on the screen: ${t}`),
    ...unwanted.map((t) => `should not be there: ${t}`)];
  return { ok: !say.length, text: say.join('\n'), missing, unwanted };
}

/** One line for a machine's results: "tests: 2 of 3 passed". */
function summary(results) {
  const good = results.filter((r) => r.ok).length;
  return `tests: ${good === results.length ? `${good} passed` : `${good} of ${results.length} passed`}`;
}

/** The line (from 0) of a test's name in the project file's text, for the Problems view. */
function lineOf(fileText, name) {
  const lines = String(fileText).split('\n');
  let i = lines.findIndex((l) => /"tests"\s*:/.test(l));
  if (i < 0) return 0;
  const want = JSON.stringify(name);
  for (let k = i; k < lines.length; k++) if (/"name"\s*:/.test(lines[k]) && lines[k].includes(want)) return k;
  return i;
}

/** A folder name for a test's result. */
const folderName = (t) => `${t.index + 1}-${t.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'test'}`;

module.exports = { AFTER_MS, parse, forMachine, duration, plan, check, summary, lineOf, folderName };
