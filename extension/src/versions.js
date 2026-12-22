// What a kit has built (its make versions: "name: version" lines) and the notes of its make check
// ("note  SDCC 4.6.0 here, the kit was tested with 4.5.0 ..."). No VS Code in here.
'use strict';

/** make versions output -> [{ name, version }] (other lines are left out). */
function parse(output) {
  return String(output || '').split('\n').map((l) => l.match(/^([^:\s][^:]*):\s+(.+?)\s*$/))
    .filter(Boolean).map((m) => ({ name: m[1].trim(), version: m[2] }));
}

/** make check output -> the texts of its "note" lines (a different tool version, ...). */
function notes(output) {
  return String(output || '').split('\n').map((l) => l.match(/^note\s+(.+?)\s*$/)).filter(Boolean).map((m) => m[1]);
}

/** One line for a list: "kit c4c3308 · cc65 V2.19-... · ..." shortened to max characters. */
function summary(list, max = 80) {
  const s = list.map((v) => `${v.name} ${v.version}`).join(' · ');
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

module.exports = { parse, notes, summary };
