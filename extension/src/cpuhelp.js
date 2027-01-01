// The CPUs the inspector's help knows, one module for each family: cpu6502.js, cpuz80.js, cpu68000.js, cpu8086.js (only the list), cpu9900.js. Each has
//   knows(cpu), describe(cpu, bytes, machine, address), list(cpu, machine), page(machine) -> { find: what one can look for, legend }
// No VS Code in here.
'use strict';
const FAMILIES = [require('./cpu6502'), require('./cpuz80'), require('./cpu68000'), require('./cpu8086'), require('./cpu9900')];

const of = (cpu) => FAMILIES.find((f) => f.knows(cpu)) || null;
const knows = (cpu) => !!of(cpu);
const describe = (cpu, bytes, machine, at) => (knows(cpu) ? of(cpu).describe(cpu, bytes, machine, at) : null);
/** Is the instruction the one the listing's line shows? Without bytes in the line only the name can tell. */
const same = (cpu, name, text) => (of(cpu).same ? of(cpu).same(name, text) : new RegExp(`^\\s*${name}\\b`, 'i').test(text));
/** The most bytes of an instruction; the 68000's listings print words, or nothing: its bytes always come from the memory. */
const longest = (cpu) => (/^680/.test(cpu) ? 10 : /^8086/.test(cpu) ? 8 : /^TMS99/.test(cpu) ? 6 : 4), fromMemory = (cpu) => /^680/.test(cpu);
const list = (cpu, machine) => (knows(cpu) ? of(cpu).list(cpu, machine) : []);
/** For the page: { cpu, find, legend }, or null for a CPU without help. */
const page = (cpu, machine) => (knows(cpu) ? { cpu: of(cpu).page(machine).title || String(cpu), ...of(cpu).page(machine) } : null);

/** The bytes a listing's line begins with ("A9 00     LDA #$00"), or [] when the emulator prints none. */
function lineBytes(text) {
  const b = /^((?:[0-9A-F]{2}\s)+)/i.exec(`${text} `);
  return b ? b[1].trim().split(/\s+/).map((x) => parseInt(x, 16)) : [];
}

module.exports = { knows, describe, same, longest, fromMemory, list, page, lineBytes };
