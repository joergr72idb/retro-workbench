// The TMS9900 (TI-99/4A) for the inspector's help: what an instruction does, its flags and its time, from its bytes.
// Sources: TI's TMS 9900 Microprocessor Data Manual, May 1976 (times: table 3, PDF p. 28-29), Morley, Fundamentals of TI-99/4A
// Assembly Language (flags PDF p. 49, instructions p. 49-57, app. A) and the Hardware Manual for the TI-99/4A (pitfalls, PDF
// p. 46-50; the slow memory p. 32). Names, lengths and operands compared, for every opcode, with the disassembler of the kit's MAME.
// No VS Code in here.
'use strict';

const LAE = 'L> A> EQ', SUM = 'L> A> EQ C OV';
const h4 = (n) => `>${(n & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')}`;
const s8 = (n) => (n & 0x80 ? n - 0x100 : n);

// name: [what it does, flags]
const SET = {
  A: ['adds the first word to the second', SUM], AB: ['adds the first byte to the second', `${SUM} OP`], ABS: ['makes the value positive; the flags tell about the old one', `${LAE} OV, C = 0`], AI: ['adds a number to a register', SUM],
  ANDI: ['keeps only the bits that are 1 in the number', LAE], B: ['jumps to an address; B *R11 is the return from BL', ''], BL: ['calls a subroutine: the way back goes to R11, not on a stack', ''],
  BLWP: ['calls a subroutine with its own registers: takes WP and PC from two words, keeps the old WP, PC and flags in the new R13, R14, R15', ''], C: ['compares two words: the flags speak about the first', LAE], CB: ['compares two bytes: the flags speak about the first; OP about the bits of the first', `${LAE} OP`],
  CI: ['compares a register with a number', LAE], CKOF: ['an external instruction', ''], CKON: ['an external instruction', ''], CLR: ['sets a word to 0', ''], COC: ['are all bits that are 1 in the first also 1 in the register?', 'EQ'], CZC: ['are all bits that are 1 in the first 0 in the register?', 'EQ'],
  DEC: ['takes 1 away', SUM], DECT: ['takes 2 away', SUM], DIV: ['the register and the next one (32 bits) / the first, without sign: the result in the register, the rest in the next. Too large or by 0: only OV is set', 'OV'],
  IDLE: ['waits for an interrupt', ''], INC: ['adds 1', SUM], INCT: ['adds 2: the next word', SUM], INV: ['turns over all bits', LAE],
  JEQ: ['jumps when equal, or 0: EQ is 1', ''], JGT: ['jumps when greater, with sign: A> is 1', ''], JH: ['jumps when higher, without sign: L> is 1, EQ is 0', ''], JHE: ['jumps when higher or equal, without sign: L> or EQ is 1', ''], JL: ['jumps when lower, without sign: L> and EQ are 0', ''],
  JLE: ['jumps when lower or equal, without sign: L> is 0 or EQ is 1', ''], JLT: ['jumps when less, with sign: A> and EQ are 0', ''], JMP: ['jumps always', ''], JNC: ['jumps without a carry: C is 0', ''], JNE: ['jumps when not equal, or not 0: EQ is 0', ''],
  JNO: ['jumps without an overflow: OV is 0', ''], JOC: ['jumps with a carry: C is 1', ''], JOP: ['jumps when the number of 1 bits is odd: OP is 1', ''], LDCR: ['sends 1 to 16 bits to the CRU, from the address in R12 on, the lowest bit first; up to 8 come from a byte', `${LAE}, OP up to 8 bits`],
  LI: ['loads a number into a register', LAE], LIMI: ['sets which interrupts may come: 0 none, 2 the picture\'s and the cards\'', 'the interrupt mask'], LREX: ['an external instruction', ''], LWPI: ['sets where the 16 registers are in the memory', ''],
  MOV: ['copies a word; it reads the destination first', LAE], MOVB: ['copies a byte; in a register it is the high one. It reads the destination first', `${LAE} OP`], MPY: ['the first x the register, without sign: 32 bits in the register and the next one', ''], NEG: ['0 - value: the other sign', SUM], NOP: ['does nothing (JMP to the next instruction)', ''],
  ORI: ['sets the bits that are 1 in the number', LAE], RSET: ['an external instruction', ''], RTWP: ['returns from BLWP, XOP or an interrupt: WP, PC and the flags from R13, R14, R15', 'all'], S: ['takes the first word from the second', SUM], SB: ['takes the first byte from the second', `${SUM} OP`],
  SBO: ['sets a CRU bit to 1', ''], SBZ: ['sets a CRU bit to 0', ''], SETO: ['sets all bits of a word: >FFFF', ''], SLA: ['shifts left: x 2 for each place; OV = the sign changed on the way', SUM], SOC: ['sets the bits that are 1 in the first: OR', LAE], SOCB: ['the same with bytes: OR', `${LAE} OP`],
  SRA: ['shifts right, the sign stays', `${LAE} C`], SRC: ['turns right: the lowest bit comes in at the top', `${LAE} C`], SRL: ['shifts right, 0 comes in', `${LAE} C`], STCR: ['reads 1 to 16 bits from the CRU, from the address in R12 on, the lowest bit first; up to 8 go to a byte', `${LAE}, OP up to 8 bits`],
  STST: ['stores the flags in a register', ''], STWP: ['stores where the registers are in a register', ''], SWPB: ['exchanges the two bytes of a word', ''], SZC: ['clears the bits that are 1 in the first', LAE], SZCB: ['the same with bytes', `${LAE} OP`], TB: ['reads a CRU bit into EQ', 'EQ'],
  X: ['runs the word there as an instruction', "the other instruction's"], XOP: ['calls the routine of a vector at >0040 + 4 x n with its own registers; its R11 = the address of the first', 'X = 1'], XOR: ['turns over the bits that are 1 in the first', LAE],
};
const TWO = { 4: 'SZC', 5: 'SZCB', 6: 'S', 7: 'SB', 8: 'C', 9: 'CB', 10: 'A', 11: 'AB', 12: 'MOV', 13: 'MOVB', 14: 'SOC', 15: 'SOCB' };
const ONE = ['BLWP', 'B', 'X', 'CLR', 'NEG', 'INV', 'INC', 'INCT', 'DEC', 'DECT', 'BL', 'SWPB', 'SETO', 'ABS'];
const JUMPS = ['JMP', 'JLT', 'JLE', 'JEQ', 'JHE', 'JGT', 'JNE', 'JNC', 'JOC', 'JNO', 'JL', 'JH', 'JOP'];
const REG = ['COC', 'CZC', 'XOR', 'XOP', 'LDCR', 'STCR', 'MPY', 'DIV'];

/** An operand's two bits and register: how it is written, its value and place in words, what it costs. word: the next one of the program. */
function operand(t, r, byte, word) {
  const o = { t, r, byte, addr: null, c: 0, m: 0, side: '' }, what = byte ? 'the byte' : 'the word';
  if (t === 0) return { ...o, form: `R${r}`, gen: 'R', value: byte ? `the high byte of R${r}` : `R${r}`, place: `the registers' own memory, R${r}` };
  if (t === 1) return { ...o, form: `*R${r}`, gen: '*R', value: `${what} at R${r}`, place: `R${r}`, c: 4, m: 1 };
  if (t === 3) return { ...o, form: `*R${r}+`, gen: '*R+', value: `${what} at R${r}`, place: `R${r}`, side: `; then R${r} + ${byte ? 1 : 2}`, c: byte ? 6 : 8, m: 2 };
  const a = word();
  if (!r) return { ...o, form: `@${h4(a)}`, gen: '@n', value: `${what} at ${h4(a)}`, place: h4(a), addr: a, c: 8, m: 1 };
  const d = a & 0x8000 ? `R${r} - ${0x10000 - a}` : `${h4(a)} + R${r}`, near = a < 256 ? `R${r} + ${a}` : d;
  return { ...o, form: `@${h4(a)}(R${r})`, gen: '@n(R)', value: `${what} at ${near}`, place: near, c: 8, m: 2 };
}

/** What a two-operand instruction does with these. */
function twoDoes(name, s, d) {
  const sv = s.value, dv = d.value, n = name.replace(/B$/, ''), same = s.form === d.form && s.t < 3;
  const t = { A: `${dv} = itself + ${sv}`, S: same ? `${dv} = 0` : `${dv} = itself - ${sv}`, C: same ? `compares ${sv} with itself` : `compares ${sv} with ${dv}`, MOV: same ? `only sets the flags: how is ${sv} to 0?` : `copies ${sv} to ${dv}`,
    SOC: `sets the bits in ${dv} that are 1 in ${sv}`, SZC: `clears the bits in ${dv} that are 1 in ${sv}` }[n];
  return t + s.side + d.side;
}

/** The instruction at the start of bytes: { name, form, gen, does, flags, size, c, more, m, address, writes, note, jump, ... }; name null: none; null: cut off. */
function decode(bytes, at = null) {
  let p = 0, short = false;
  const word = () => { const a = bytes[p], b = bytes[p + 1]; p += 2; if (a === undefined || b === undefined) { short = true; return 0; } return a * 256 + b; };
  const r = one(word(), word, at);
  if (short) return null;
  const size = p;
  if (!r) return { name: null, form: '', gen: '', does: 'no instruction of the TMS9900: it goes on to the next word', flags: '', size, c: 6, more: 0, m: 1, address: null, writes: false, note: '' };
  return { more: 0, note: '', address: null, writes: false, flags: SET[r.name][1], ...r, size };
}

function one(op, word, at) {
  const reg = op & 15, top = op >> 12, src = (byte) => operand(op >> 4 & 3, reg, byte, word);
  if (TWO[top]) {
    const name = TWO[top], byte = !!(top & 1), s = src(byte), d = operand(op >> 10 & 3, op >> 6 & 15, byte, word), cmp = name === 'C' || name === 'CB';
    return { name, form: `${s.form},${d.form}`, gen: 'g,g', s, d, does: twoDoes(name, s, d), c: 14 + s.c + d.c, m: (cmp ? 3 : 4) + s.m + d.m, address: d.addr !== null ? d.addr : s.addr, writes: !cmp && d.addr !== null,
      note: !cmp && d.t && /^MOV/.test(name) && d.addr !== null && d.addr >= 0x8400 && d.addr < 0xA000 ? 'it reads the place first, as every MOV and MOVB' : '' };
  }
  if (op >= 0x2000 && op < 0x4000) {
    const name = REG[(op >> 10) - 8], x = op >> 6 & 15, n = x || 16;
    if (name === 'LDCR' || name === 'STCR') {
      const s = src(n <= 8), bits = `${n} bit${n > 1 ? 's' : ''}`, load = name === 'LDCR';
      return { name, form: `${s.form},${n}`, gen: 'g,n', s, n, does: (load ? `sends the lowest ${bits} of ${s.value} to the CRU, from the address in R12 on` : `reads ${bits} from the CRU into ${s.value}, from the address in R12 on`) + s.side,
        flags: n <= 8 ? `${LAE} OP` : LAE, c: (load ? 20 + 2 * n : n < 8 ? 42 : n === 8 ? 44 : n < 16 ? 58 : 60) + s.c, m: (load ? 3 : 4) + s.m, address: s.addr, writes: !load && s.addr !== null };
    }
    const s = src(false), R = `R${x}`, next = `R${x + 1}`, form = name === 'XOP' ? `${s.form},${x}` : `${s.form},${R}`, base = { s, x, form, gen: name === 'XOP' ? 'g,n' : 'g,R', address: s.addr };
    const more = { COC: [`EQ = all bits that are 1 in ${s.value} are 1 in ${R}`, 14, 3], CZC: [`EQ = all bits that are 1 in ${s.value} are 0 in ${R}`, 14, 3], XOR: [`turns over the bits in ${R} that are 1 in ${s.value}`, 14, 4],
      MPY: [`${R} and ${next} (32 bits) = ${R} x ${s.value}, without sign`, 52, 5], DIV: [`${R} = ${R} and ${next} (32 bits) / ${s.value}, without sign; ${next} = the rest`, 92, 6],
      XOP: [`calls the routine whose WP and PC are at ${h4(0x40 + 4 * x)}; its R11 = the address ${s.place}`, 36, 8] }[name];
    return { ...base, name, does: more[0] + s.side, c: more[1] + s.c, m: more[2] + s.m, more: name === 'DIV' ? 32 : 0, note: name === 'DIV' ? `when the result is too large, or by 0: 16 clocks, only OV is set${s.c ? ', the operand comes on top' : ''}` : '' };
  }
  if (op >= 0x1000 && op < 0x2000) {
    const k = op >> 8 & 15, d = s8(op & 255);
    if (k > 12) {
      const name = ['SBO', 'SBZ', 'TB'][k - 13], bit = `the CRU bit at R12${d ? ` ${d < 0 ? '-' : '+'} ${2 * Math.abs(d)}` : ''}`;
      return { name, form: String(d), gen: 'n', does: name === 'TB' ? `EQ = ${bit}` : `sets ${bit} to ${name === 'SBO' ? 1 : 0}`, c: 12, m: 2 };
    }
    const name = JUMPS[k], to = at === null ? null : (at + 2 + 2 * d) & 0xFFFF;
    if (op === 0x1000) return { name: 'NOP', form: '', gen: '', does: SET.NOP[0], c: 10, m: 1, jump: 2 };
    return { name, form: to === null ? `$${d < -1 ? '-' : '+'}${Math.abs(2 * d + 2)}` : h4(to), gen: 'near', does: SET[name][0], c: k ? 8 : 10, m: 1, jump: 2 + 2 * d, taken: k ? 10 : 0 };
  }
  if (op >= 0x0800 && op < 0x0C00) {
    const name = ['SRA', 'SRL', 'SLA', 'SRC'][(op >> 8) - 8], n = op >> 4 & 15, by = `${n} place${n > 1 ? 's' : ''}`;
    return { name, form: `R${reg},${n}`, gen: 'R,n', x: reg, does: `${{ SRA: 'shifts', SRL: 'shifts', SLA: 'shifts', SRC: 'turns' }[name]} R${reg} ${name === 'SLA' ? 'left' : 'right'} by ${n ? by : 'the lowest 4 bits of R0 (0: 16 places)'}${{ SRA: ', the sign stays', SRL: ', 0 comes in', SLA: '', SRC: '' }[name]}`,
      c: n ? 12 + 2 * n : 22, more: n ? 0 : 30, m: n ? 3 : 4 };
  }
  if (op >= 0x0400 && op < 0x0780) {
    const name = ONE[(op - 0x0400) >> 6], s = src(false), call = name === 'BL' || name === 'B', v = s.value;
    const does = { BLWP: `calls a subroutine: WP and PC come from ${s.t ? `the two words at ${s.place}` : `R${reg} and R${reg + 1}`}; the old WP, PC and flags go to the new R13, R14, R15`, B: op === 0x045B ? 'returns from the subroutine: jumps to the address in R11' : `jumps to ${s.t === 2 || s.t ? s.place : `the memory of R${reg}`}`,
      X: `runs ${v} as an instruction`, CLR: `sets ${v} to 0`, NEG: `${v} = 0 - itself: the other sign`, INV: `turns over all bits of ${v}`, INC: `adds 1 to ${v}`, INCT: `adds 2 to ${v}`, DEC: `takes 1 from ${v}`, DECT: `takes 2 from ${v}`,
      BL: `calls the subroutine at ${s.t ? s.place : `the memory of R${reg}`}: the way back goes to R11`, SWPB: `exchanges the two bytes of ${v}`, SETO: `sets all bits of ${v}: >FFFF`, ABS: `makes ${v} positive` }[name];
    const [c, m] = { BLWP: [26, 6], B: [8, 2], X: [8, 2], BL: [12, 3], ABS: [12, 2], NEG: [12, 3] }[name] || [10, 3];
    return { name, form: s.form, gen: 'g', s, does: does + s.side, c: c + s.c, m: m + s.m, address: s.addr, writes: s.addr !== null && !call && name !== 'X' && name !== 'BLWP', jumps: call || name === 'BLWP', note: name === 'ABS' ? '2 clocks and 1 access more when it was negative' : name === 'X' ? 'and the time of that instruction, less 4 clocks and 1 access' : '' };
  }
  if (op >= 0x0200 && op < 0x0400) {
    const k = op >> 5 & 15;                                                              // the chip does not look at the bits that are not used
    if (k < 5) {
      const name = ['LI', 'AI', 'ANDI', 'ORI', 'CI'][k], n = word(), R = `R${reg}`, v = n > 9 ? `${h4(n)}${n >= 0xF000 ? ` (-${0x10000 - n})` : ''}` : String(n);
      return { name, form: `${R},${h4(n)}`, gen: 'R,n', x: reg, does: { LI: `${R} = ${v}`, AI: n >= 0x8000 ? `takes ${0x10000 - n} from ${R}` : `adds ${v} to ${R}`, ANDI: `keeps only the bits of ${R} that are 1 in ${h4(n)}`, ORI: `sets the bits in ${R} that are 1 in ${h4(n)}`, CI: `compares ${R} with ${v}` }[name], c: name === 'LI' ? 12 : 14, m: k === 0 || k === 4 ? 3 : 4 };
    }
    if (k < 7) return { name: k === 5 ? 'STWP' : 'STST', form: `R${reg}`, gen: 'R', x: reg, does: k === 5 ? `R${reg} = WP, where the registers are` : `R${reg} = the flags and the interrupt mask`, c: 8, m: 2 };
    if (k === 9) return null;
    if (k === 7) { const n = word(); return { name: 'LWPI', form: h4(n), gen: 'n', does: `the registers are at ${h4(n)} from now on: R0 there, R1 two bytes further, ...`, c: 10, m: 2, address: n }; }
    if (k === 8) { const n = word() & 15; return { name: 'LIMI', form: String(n), gen: 'n', does: n ? `allows the interrupts up to level ${n}` : 'holds all interrupts off', c: 16, m: 2 }; }
    if (k === 12) return { name: 'RTWP', form: '', gen: '', does: SET.RTWP[0], c: 14, m: 4 };
    const name = { 10: 'IDLE', 11: 'RSET', 13: 'CKON', 14: 'CKOF', 15: 'LREX' }[k];
    return { name, form: '', gen: '', does: SET[name][0], c: 12, m: 1, note: 'not for the TI-99/4A: most consoles take it for an output to the CRU' };
  }
  return null;
}

const knows = (cpu) => String(cpu) === 'TMS9900';

/** "14 clocks + 4 for each slow one of 4 memory accesses" */
function timeText(r) {
  const c = r.taken ? `${r.c} clocks, ${r.taken} when it jumps` : `${r.c}${r.more ? `-${r.c + r.more}` : ''} clocks`;
  return `${c}${r.taken ? ';' : ''} + 4 ${r.m === 1 ? 'when its memory access is a slow one' : `for each slow one of ${r.m} memory accesses`}`;
}

/** An instruction from its bytes, for the line under the listing: as cpu6502.describe, with at = its address. */
function describe(cpu, bytes, machine, at = null) {
  const r = knows(cpu) && bytes ? decode(bytes, at) : null;
  if (!r) return null;
  return { name: r.name, form: r.form, does: r.does, flags: r.flags, cycles: timeText(r), note: r.note, address: r.address, writes: r.writes, port: null, restart: r.name === 'XOP' ? `XOP ${r.x}` : r.name === 'BL' && r.address !== null ? r.form.replace(/^/, 'BL ') : null };
}

/** Whether a listing's line is this instruction: after its bytes, when it has them; MAME writes JMP for NOP. */
const same = (name, text) => !name || new RegExp(`^\\s*(?:[0-9a-f]{2}\\s+)*(${name}${name === 'NOP' ? '|JMP' : ''})\\b`, 'i').test(text);

/** The instruction set for a list, as cpu6502.list: times with registers only and with the slowest operands. */
let made = null;
function list(cpu) {
  if (!knows(cpu)) return [];
  if (made) return made;
  const by = new Map();
  for (let op = 0; op < 0x10000; op++) {
    const r = decode([op >> 8, op & 255, 0, 1, 0, 1]);
    if (!r.name) continue;
    if (!by.has(r.name)) by.set(r.name, { name: r.name, does: SET[r.name][0], flags: SET[r.name][1], isNew: false, f: { form: r.gen, low: Infinity, high: 0, op, n: 0, note: '' } });
    const { f } = by.get(r.name);
    f.low = Math.min(f.low, r.c); f.high = Math.max(f.high, r.c + r.more, r.taken || 0, r.name === 'ABS' ? r.c + 2 : 0); f.n++;
    if (/^not for/.test(r.note)) f.note = r.note;
  }
  return (made = [...by.values()].map(({ f, ...e }) => ({ ...e, forms: [{ form: f.form, cycles: f.low === f.high ? String(f.low) : `${f.low}-${f.high}`, note: f.note, op: `$${h4(f.op).slice(1)}${f.n > 1 ? '..' : ''}`, all: `${f.n} opcode${f.n > 1 ? 's, the first is' : ':'} $${h4(f.op).slice(1)}`, n: f.n }] }))
    .sort((a, b) => (a.name < b.name ? -1 : 1)));
}

const page = () => ({ find: 'MOVB, carry, sign, JH, $045B',
  legend: 'Time in clocks, 3 million a second: from the shortest to the longest, by the operands. Each memory access takes 4 more, except in the console\'s ROM ($0000-$1FFF) and its small RAM ($8300-$83FF): a register is memory too. > is TI\'s sign for hex, as $ here. g: R, *R, *R+ (then R + 2, with bytes + 1), @n, @n(R) (not with R0). ' +
    'near: up to 128 words away. L> higher without sign, A> greater with sign, EQ equal or 0, C carry, OV overflow, OP an odd number of 1 bits. After C x,y a condition speaks about x; after other instructions about the result and 0. Bit 0 is the highest in TI\'s books.' });

module.exports = { knows, decode, describe, same, list, page, timeText, SET };
