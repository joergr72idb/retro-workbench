// The CPUs the inspector's help knows, one module for each family: cpu6502.js, cpuz80.js. Each has
//   knows(cpu), describe(cpu, bytes, machine), list(cpu, machine), page(machine) -> { find: what one can look for, legend }
// No VS Code in here.
'use strict';
const FAMILIES = [require('./cpu6502'), require('./cpuz80')];

const of = (cpu) => FAMILIES.find((f) => f.knows(cpu)) || null;
const knows = (cpu) => !!of(cpu);
const describe = (cpu, bytes, machine) => (knows(cpu) ? of(cpu).describe(cpu, bytes, machine) : null);
const list = (cpu, machine) => (knows(cpu) ? of(cpu).list(cpu, machine) : []);
/** For the page: { cpu, find, legend }, or null for a CPU without help. */
const page = (cpu, machine) => (knows(cpu) ? { cpu: String(cpu), ...of(cpu).page(machine) } : null);

/** The bytes a listing's line begins with ("A9 00     LDA #$00"), or [] when the emulator prints none. */
function lineBytes(text) {
  const b = /^((?:[0-9A-F]{2}\s)+)/i.exec(`${text} `);
  return b ? b[1].trim().split(/\s+/).map((x) => parseInt(x, 16)) : [];
}

module.exports = { knows, describe, list, page, lineBytes };
