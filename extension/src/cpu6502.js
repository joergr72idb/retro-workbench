// The 6502 family for the inspector's help: what an instruction does, its flags and its cycles, from its opcode. The 6502
// (Atari XL), the 6510 (C64) and the 65C02 without the bit instructions (enhanced Apple IIe). Sources: Commodore 64
// Programmer's Reference Guide p. 232-259, NCR 65C02 data sheet in the Apple IIe Technical Reference Manual p. 206-217. The
// opcodes were compared with cc65's disassembler, the cycles with atari800 and AppleWin. No VS Code in here.
'use strict';

// mode: how it is written, how many bytes
const MODES = {
  imp: ['', 1], acc: ['A', 1], imm: ['#n', 2], zp: ['zp', 2], zpx: ['zp,X', 2], zpy: ['zp,Y', 2], abs: ['abs', 3], abx: ['abs,X', 3], aby: ['abs,Y', 3],
  inx: ['(zp,X)', 2], iny: ['(zp),Y', 2], izp: ['(zp)', 2], ind: ['(abs)', 3], iax: ['(abs,X)', 3], rel: ['target', 2],
};
// cycles by what an instruction does with the memory; a + is one more when the index crosses a page
const READ = { imm: '2', zp: '3', zpx: '4', zpy: '4', abs: '4', abx: '4+', aby: '4+', inx: '6', iny: '5+', izp: '5' };
const WRITE = { zp: '3', zpx: '4', zpy: '4', abs: '4', abx: '5', aby: '5', inx: '6', iny: '6', izp: '5' };
const CHANGE = { acc: '2', zp: '5', zpx: '6', abs: '6', abx: '7' };
const eight = (b) => `imm:${b + 8} zp:${b + 4} zpx:${b + 20} abs:${b + 12} abx:${b + 28} aby:${b + 24} inx:${b} iny:${b + 16}`;

// name: [what it does, flags, opcodes (mode:number), cycles, further opcodes of the 65C02]
const SET = {
  ADC: ['adds the value and the carry to A (CLC first for a plain sum)', 'N V Z C', eight(0x61), READ, 'izp:114'],
  AND: ['A = A and value: keeps only the bits that are 1 in both', 'N Z', eight(0x21), READ, 'izp:50'],
  ASL: ['shifts all bits left: twice the value, the top bit goes to the carry', 'N Z C', 'acc:10 zp:6 zpx:22 abs:14 abx:30', CHANGE],
  BCC: ['branches when the carry is 0: after a compare, less than', '', 'rel:144', '2b'],
  BCS: ['branches when the carry is 1: after a compare, greater or equal', '', 'rel:176', '2b'],
  BEQ: ['branches when Z is 1: equal, or zero', '', 'rel:240', '2b'],
  BIT: ['tests bits: Z is 1 when A and value have none in common; N and V are bits 7 and 6 of the value', 'N V Z', 'zp:36 abs:44', READ, 'imm:137 zpx:52 abx:60'],
  BMI: ['branches when N is 1: bit 7 was set', '', 'rel:48', '2b'],
  BNE: ['branches when Z is 0: not equal, or not zero', '', 'rel:208', '2b'],
  BPL: ['branches when N is 0: bit 7 was clear', '', 'rel:16', '2b'],
  BRA: ['branches always', '', '', '3p', 'rel:128'],
  BRK: ['stops with an interrupt: saves PC + 2 and the flags, goes through the vector at $FFFE', 'I', 'imp:0', '7'],
  BVC: ['branches when V is 0', '', 'rel:80', '2b'],
  BVS: ['branches when V is 1', '', 'rel:112', '2b'],
  CLC: ['carry = 0, before an addition', 'C', 'imp:24', '2'],
  CLD: ['decimal mode off', 'D', 'imp:216', '2'],
  CLI: ['allows interrupts (IRQ)', 'I', 'imp:88', '2'],
  CLV: ['V = 0', 'V', 'imp:184', '2'],
  CMP: ['compares A with the value: Z = equal, C = A is greater or equal', 'N Z C', eight(0xC1), READ, 'izp:210'],
  CPX: ['compares X with the value: Z = equal, C = X is greater or equal', 'N Z C', 'imm:224 zp:228 abs:236', READ],
  CPY: ['compares Y with the value: Z = equal, C = Y is greater or equal', 'N Z C', 'imm:192 zp:196 abs:204', READ],
  DEC: ['takes 1 from the memory', 'N Z', 'zp:198 zpx:214 abs:206 abx:222', CHANGE, 'acc:58'],
  DEX: ['X = X - 1', 'N Z', 'imp:202', '2'],
  DEY: ['Y = Y - 1', 'N Z', 'imp:136', '2'],
  EOR: ['A = A exclusive-or value: turns over the bits that are 1 in the value', 'N Z', eight(0x41), READ, 'izp:82'],
  INC: ['adds 1 to the memory', 'N Z', 'zp:230 zpx:246 abs:238 abx:254', CHANGE, 'acc:26'],
  INX: ['X = X + 1', 'N Z', 'imp:232', '2'],
  INY: ['Y = Y + 1', 'N Z', 'imp:200', '2'],
  JMP: ['goes to the address', '', 'abs:76 ind:108', { abs: '3', ind: '5', iax: '6' }, 'iax:124'],
  JSR: ['calls a subroutine: the way back goes on the stack', '', 'abs:32', '6'],
  LDA: ['loads A', 'N Z', eight(0xA1), READ, 'izp:178'],
  LDX: ['loads X', 'N Z', 'imm:162 zp:166 zpy:182 abs:174 aby:190', READ],
  LDY: ['loads Y', 'N Z', 'imm:160 zp:164 zpx:180 abs:172 abx:188', READ],
  LSR: ['shifts all bits right: half the value, the lowest bit goes to the carry', 'N Z C', 'acc:74 zp:70 zpx:86 abs:78 abx:94', CHANGE],
  NOP: ['does nothing', '', 'imp:234', '2'],
  ORA: ['A = A or value: sets the bits that are 1 in the value', 'N Z', eight(0x01), READ, 'izp:18'],
  PHA: ['puts A on the stack', '', 'imp:72', '3'],
  PHP: ['puts the flags on the stack', '', 'imp:8', '3'],
  PHX: ['puts X on the stack', '', '', '3', 'imp:218'],
  PHY: ['puts Y on the stack', '', '', '3', 'imp:90'],
  PLA: ['takes A from the stack', 'N Z', 'imp:104', '4'],
  PLP: ['takes the flags from the stack', 'all', 'imp:40', '4'],
  PLX: ['takes X from the stack', 'N Z', '', '4', 'imp:250'],
  PLY: ['takes Y from the stack', 'N Z', '', '4', 'imp:122'],
  ROL: ['turns the bits left through the carry', 'N Z C', 'acc:42 zp:38 zpx:54 abs:46 abx:62', CHANGE],
  ROR: ['turns the bits right through the carry', 'N Z C', 'acc:106 zp:102 zpx:118 abs:110 abx:126', CHANGE],
  RTI: ['back from an interrupt: takes the flags and the program counter from the stack', 'all', 'imp:64', '6'],
  RTS: ['back from a subroutine', '', 'imp:96', '6'],
  SBC: ['takes the value and the missing carry from A (SEC first for a plain difference)', 'N V Z C', eight(0xE1), READ, 'izp:242'],
  SEC: ['carry = 1, before a subtraction', 'C', 'imp:56', '2'],
  SED: ['decimal mode on: ADC and SBC count in BCD', 'D', 'imp:248', '2'],
  SEI: ['holds interrupts (IRQ) off', 'I', 'imp:120', '2'],
  STA: ['stores A', '', 'zp:133 zpx:149 abs:141 abx:157 aby:153 inx:129 iny:145', WRITE, 'izp:146'],
  STX: ['stores X', '', 'zp:134 zpy:150 abs:142', WRITE],
  STY: ['stores Y', '', 'zp:132 zpx:148 abs:140', WRITE],
  STZ: ['stores 0', '', '', WRITE, 'zp:100 zpx:116 abs:156 abx:158'],
  TAX: ['X = A', 'N Z', 'imp:170', '2'],
  TAY: ['Y = A', 'N Z', 'imp:168', '2'],
  TRB: ['clears the bits in the memory that are 1 in A; Z is 1 when none of them was set', 'Z', '', { zp: '5', abs: '6' }, 'zp:20 abs:28'],
  TSB: ['sets the bits in the memory that are 1 in A; Z is 1 when none of them was set', 'Z', '', { zp: '5', abs: '6' }, 'zp:4 abs:12'],
  TSX: ['X = stack pointer', 'N Z', 'imp:186', '2'],
  TXA: ['A = X', 'N Z', 'imp:138', '2'],
  TXS: ['stack pointer = X', '', 'imp:154', '2'],
  TYA: ['A = Y', 'N Z', 'imp:152', '2'],
};

/** The CPUs of the kits (retrokit.json "cpu") this knows: name -> is it a 65C02. */
const CPUS = { 6502: false, 6510: false, '65C02': true };
const knows = (cpu) => Object.hasOwn(CPUS, String(cpu));

/** What is different on the 65C02, for one opcode. */
function cmos(op, r) {
  if ([0x1E, 0x3E, 0x5E, 0x7E].includes(op)) return { ...r, cycles: '6+' };
  if (op === 0xDE || op === 0xFE) return { ...r, note: "7 cycles in the emulator, 6 in Apple's manual" };
  if (op === 0x6C) return { ...r, cycles: '6' };
  if (op === 0x89) return { ...r, flags: 'Z', does: 'tests bits: Z is 1 when A and value have none in common' };
  if (op === 0x00) return { ...r, flags: 'I D' };
  if (r.name === 'ADC' || r.name === 'SBC') return { ...r, note: '1 cycle more in decimal mode' };
  return r;
}

const tables = new Map();
/** All opcodes of a CPU: Map(opcode -> { op, name, mode, does, flags, cycles, note }). */
function table(cpu) {
  const c = CPUS[cpu];
  if (tables.has(c)) return tables.get(c);
  const t = new Map();
  for (const [name, [does, flags, ops, cycles, more]] of Object.entries(SET))
    for (const x of `${ops} ${c && more ? more : ''}`.split(' ').filter(Boolean)) {
      const [mode, n] = x.split(':'), op = Number(n);
      const r = { op, name, mode, does: mode === 'acc' && /^(INC|DEC)$/.test(name) ? `${name === 'INC' ? 'adds 1 to' : 'takes 1 from'} A` : does,
        flags, cycles: typeof cycles === 'string' ? cycles : cycles[mode] };
      t.set(op, c ? cmos(op, r) : op === 0x6C ? { ...r, note: 'an address that ends in $FF takes its high byte from the same page: a fault of this CPU' } : r);
    }
  tables.set(c, t);
  return t;
}

/** "4+" -> "4 cycles, 1 more across a page". */
function cyclesText(c) {
  const n = parseInt(c, 10), end = c.slice(String(n).length);
  return `${n} cycles${{ '+': ', 1 more across a page', b: ', 3 when it branches, 4 into another page', p: ', 1 more into another page' }[end] || ''}`;
}

/** An instruction from its bytes: { name, form, does, flags, cycles, note, writes }, or null for no byte. An opcode the CPU's books do not name says so. */
function describe(cpu, bytes) {
  if (!knows(cpu) || !bytes || !bytes.length) return null;
  const r = table(cpu).get(bytes[0]);
  if (!r) return { name: null, form: '', does: CPUS[cpu] ? 'not an instruction of this CPU: it does nothing' : 'not in the books: data, or an undocumented instruction', flags: '', cycles: '', note: '' };
  const zero = bytes[1], word = bytes[1] + 256 * bytes[2];
  const address = { zp: zero, zpx: zero, zpy: zero, inx: zero, iny: zero, izp: zero, abs: word, abx: word, aby: word, ind: word, iax: word }[r.mode];
  return { name: r.name, form: MODES[r.mode][0], does: r.does, flags: r.flags, cycles: cyclesText(r.cycles), note: r.note || '',
    address: Number.isInteger(address) ? address : null, writes: /^(ST[AXYZ]|TRB|TSB)$/.test(r.name) || (/^(ASL|LSR|ROL|ROR|INC|DEC)$/.test(r.name) && r.mode !== 'acc') };
}

/** The whole instruction set for a list: [{ name, does, flags, forms: [{ form, op: "$A9", cycles }] }], by name. */
function list(cpu) {
  const by = new Map();
  for (const r of table(cpu).values()) {
    if (!by.has(r.name)) by.set(r.name, { name: r.name, does: SET[r.name][0], flags: r.flags, isNew: !SET[r.name][2], forms: [] });
    by.get(r.name).forms.push({ form: MODES[r.mode][0], op: `$${r.op.toString(16).toUpperCase().padStart(2, '0')}`, cycles: r.cycles.replace(/[bp]$/, '+'), note: r.note || '' });
  }
  return [...by.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
}

const page = () => ({ find: 'LDA, carry, stack, $A9, (zp),Y',
  legend: 'Cycles: + is one more across a page, or when a branch is taken. zp: an address below $0100, abs: any address. *: point at it for a note.' });

module.exports = { knows, table, describe, list, page, MODES };
