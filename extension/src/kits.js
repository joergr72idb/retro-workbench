// Kits: find the retrokit.json files, check the required fields, fill the command templates.
// No VS Code in here, so the unit tests run in plain Node.
'use strict';
const fs = require('fs');
const path = require('path');
const memory = require('./memory');

const FORMAT = '0.1';

// decision 3 in CONCEPT.md: what makes a kit importable
const REQUIRED = [
  ['retrokit'], ['kit'], ['machine'], ['name'], ['setup'],
  ['program', 'formats'], ['program', 'give_as'],
  ['commands', 'check'], ['commands', 'build'], ['commands', 'run'], ['commands', 'shot'],
  ['shot', 'outputs'], ['shot', 'shot_ms'],
];

function get(obj, keys) {
  return keys.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

/** Problems that make a description unusable (empty list = importable). */
function validate(desc) {
  const problems = [];
  if (!desc || typeof desc !== 'object' || Array.isArray(desc)) return ['not a JSON object'];
  for (const keys of REQUIRED) {
    const v = get(desc, keys);
    if (v === undefined || v === null || v === '') problems.push(`missing ${keys.join('.')}`);
  }
  if (desc.retrokit !== undefined && String(desc.retrokit).split('.')[0] !== FORMAT.split('.')[0])
    problems.push(`format ${desc.retrokit}, this extension reads ${FORMAT}`);
  for (const [name, cmd] of Object.entries(desc.commands || {}))
    if (cmd !== null && typeof cmd !== 'string') problems.push(`commands.${name} is not a string`);
  problems.push(...memory.validate(desc.memory));
  if (desc.commands && desc.commands.disk) {
    const dk = desc.disk || {};
    if (typeof dk.extension !== 'string' || !/^\.\w+$/.test(dk.extension)) problems.push('commands.disk needs disk.extension (e.g. ".d64")');
    if (!/\{image\}/.test(desc.commands.disk)) problems.push('commands.disk must use {image} (where the image goes)');
  }
  if (desc.commands && desc.commands.new) {
    const t = desc.template || {};
    if (!/\{dir\}/.test(desc.commands.new)) problems.push('commands.new must use {dir} (the project folder)');
    for (const k of ['core', 'machine', 'creates', 'program'])
      if (typeof t[k] !== 'string' || !t[k]) problems.push(`commands.new needs template.${k}`);
  }
  return problems;
}

/** Reads DIR/retrokit.json: { dir, desc, problems } or null if there is none. */
function readKit(dir) {
  const file = path.join(dir, 'retrokit.json');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  let desc;
  try { desc = JSON.parse(text); } catch (e) {
    return { dir, desc: null, problems: [`retrokit.json is no valid JSON: ${e.message}`] };
  }
  return { dir, desc, problems: validate(desc) };
}

/** A folder, or a link to one (a kit linked into devkits/); a broken link or a link to a file is not. */
function isDirEntry(base, e) {
  if (e.isDirectory()) return true;
  if (!e.isSymbolicLink()) return false;
  try { return fs.statSync(path.join(base, e.name)).isDirectory(); } catch { return false; }
}

/**
 * Looks for kits in each search folder: the folder itself and its direct subfolders (links to
 * folders count, so kits can be linked into a project's devkits/). The first kit found for a
 * machine wins; later ones for the same machine are returned as `shadowed`, so the user can see
 * why a copy is not used.
 */
function findKits(searchDirs) {
  const kits = [], shadowed = [], broken = [];
  const seenDirs = new Set(), byMachine = new Map();
  for (const base of searchDirs) {
    let candidates = [base];
    try {
      candidates = candidates.concat(fs.readdirSync(base, { withFileTypes: true })
        .filter((e) => isDirEntry(base, e) && !e.name.startsWith('.'))
        .map((e) => path.join(base, e.name))
        .sort());
    } catch { continue; }
    for (const dir of candidates) {
      let real;
      try { real = fs.realpathSync(dir); } catch { continue; }
      if (seenDirs.has(real)) continue;
      seenDirs.add(real);
      const kit = readKit(real);
      if (!kit) continue;
      if (kit.problems.length) { broken.push(kit); continue; }
      if (byMachine.has(kit.desc.machine)) { shadowed.push(kit); continue; }
      byMachine.set(kit.desc.machine, kit);
      kits.push(kit);
    }
  }
  return { kits, shadowed, broken };
}

/** POSIX shell quoting: one word whatever the value holds. */
function shq(value) {
  const s = String(value);
  return /^[A-Za-z0-9_\/.:=@%+,-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * Fills a command template: {file}, {ms} and {keys} become shell-quoted values. A placeholder
 * without a value is an error (an empty keys script is the value '').
 */
function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (m, name) => {
    if (!(name in values) || values[name] === undefined || values[name] === null)
      throw new Error(`no value for {${name}} in "${template}"`);
    return shq(values[name]);
  });
}

/** Placeholders a template uses, e.g. ['file', 'ms', 'keys']. */
function placeholders(template) {
  return [...String(template).matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
}

/** Output files of a shot that are plain paths (not notes like "shot-NAME.png (shot NAME ...)"). */
function shotFiles(desc) {
  return (get(desc, ['shot', 'outputs']) || []).filter((o) => /^[\w\/.-]+$/.test(o));
}

module.exports = { FORMAT, REQUIRED, validate, readKit, findKits, shq, fill, placeholders, shotFiles };
