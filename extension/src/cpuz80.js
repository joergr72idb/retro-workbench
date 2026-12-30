// The Z80 for the inspector's help (Amstrad CPC, ZX Spectrum): what an instruction does, its flags and its time, from its
// bytes. Sources: Zilog's Z80 CPU User Manual UM008011 (instructions PDF p. 84-318), the Amstrad CPC Firmware Guide p. 83-104
// (T states, HIX/LIX and SLL). Compared, for every opcode, with the emulators of the kits: Fuse (T states) and CPCSyntaxError
// (names, sizes, T states, the CPC's microseconds, flags). No VS Code in here.
'use strict';

const R = ['B', 'C', 'D', 'E', 'H', 'L', '(HL)', 'A'], RP = ['BC', 'DE', 'HL', 'SP'], RP2 = ['BC', 'DE', 'HL', 'AF'];
const CC = ['NZ', 'Z', 'NC', 'C', 'PO', 'PE', 'P', 'M'];
const WHEN = { NZ: 'Z is 0: not equal, or not zero', Z: 'Z is 1: equal, or zero', NC: 'the carry is 0: after CP, A is greater or equal', C: 'the carry is 1: after CP, A is less than the value',
  PO: 'P/V is 0: odd parity, or no overflow', PE: 'P/V is 1: even parity, or an overflow', P: 'S is 0: bit 7 was clear', M: 'S is 1: bit 7 was set' };
const ALU = ['ADD', 'ADC', 'SUB', 'SBC', 'AND', 'XOR', 'OR', 'CP'], ROT = ['RLC', 'RRC', 'RL', 'RR', 'SLA', 'SRA', 'SLL', 'SRL'];
const SUM = 'S Z V C', BITS = 'S Z P, C = 0', TURN = 'S Z P C';

// what the whole instruction does, for the list
const SET = {
  ADC: 'adds the value and the carry', ADD: 'adds the value', AND: 'A = A and value: keeps only the bits that are 1 in both', BIT: 'tests a bit: Z is 1 when it is 0',
  CALL: 'calls a subroutine: the way back goes on the stack', CCF: 'turns the carry over', CP: 'compares A with the value: Z = equal, C = A is less',
  CPD: 'compares A with the byte at HL, then HL and BC go down by 1', CPDR: 'CPD again until the byte is found or BC is 0', CPI: 'compares A with the byte at HL, then HL + 1, BC - 1', CPIR: 'CPI again until the byte is found or BC is 0',
  CPL: 'turns over all bits of A', DAA: 'corrects A after an addition or subtraction of BCD numbers', DEC: 'takes 1 away; a register pair changes no flags', DI: 'holds interrupts off', DJNZ: 'B = B - 1, jumps when B is not 0',
  EI: 'allows interrupts, after the next instruction', EX: 'exchanges the two', EXX: "exchanges BC, DE, HL with BC', DE', HL'", HALT: 'waits for the next interrupt', IM: 'sets the interrupt mode',
  IN: 'reads a port', INC: 'adds 1; a register pair changes no flags', IND: 'reads port BC to the byte at HL, then B and HL go down by 1', INDR: 'IND again until B is 0', INI: 'reads port BC to the byte at HL, then B - 1, HL + 1', INIR: 'INI again until B is 0',
  JP: 'jumps to the address', JR: 'jumps near: up to 126 bytes back, 129 ahead', LD: 'copies the right side to the left', LDD: 'copies the byte at HL to DE, then HL, DE and BC go down by 1', LDDR: 'LDD again until BC is 0: copies a block from its end',
  LDI: 'copies the byte at HL to DE, then HL + 1, DE + 1, BC - 1', LDIR: 'LDI again until BC is 0: copies a block', NEG: 'A = 0 - A', NOP: 'does nothing', OR: 'A = A or value: sets the bits that are 1 in the value', OTDR: 'OUTD again until B is 0', OTIR: 'OUTI again until B is 0',
  OUT: 'writes a port', OUTD: 'B - 1, writes the byte at HL to port BC, then HL - 1', OUTI: 'B - 1, writes the byte at HL to port BC, then HL + 1', POP: 'takes a register pair from the stack', PUSH: 'puts a register pair on the stack',
  RES: 'clears a bit', RET: 'back from a subroutine', RETI: 'back from an interrupt', RETN: 'back from a non-maskable interrupt', RL: 'turns the bits left through the carry', RLA: 'RL A, but only the carry changes', RLC: 'turns the bits left, bit 7 also goes to the carry',
  RLCA: 'RLC A, but only the carry changes', RLD: 'turns the 4-bit digits left: low digit of A, byte at HL', RR: 'turns the bits right through the carry', RRA: 'RR A, but only the carry changes', RRC: 'turns the bits right, bit 0 also goes to the carry', RRCA: 'RRC A, but only the carry changes',
  RRD: 'turns the 4-bit digits right: low digit of A, byte at HL', RST: 'calls a routine at the start of the memory, in 1 byte', SBC: 'takes the value and the carry away', SCF: 'carry = 1', SET: 'sets a bit', SLA: 'shifts left: twice the value, bit 7 goes to the carry',
  SRA: 'shifts right and keeps the sign, bit 0 goes to the carry', SRL: 'shifts right: half the value, bit 0 goes to the carry', SUB: 'takes the value from A', XOR: 'A = A exclusive-or value: turns over the bits that are 1 in the value; XOR A is A = 0',
};
const FLAGS = { INC: 'S Z V, a pair: none', DEC: 'S Z V, a pair: none', ADD: 'S Z V C, HL IX: only C', LD: 'none, but A,I and A,R: S Z V', EX: 'none, but AF: all', POP: 'none, but AF: all', IN: "S Z P, A,(n): none" };
const SLL = 'shifts left and sets bit 0, bit 7 goes to the carry';

const h2 = (n) => `$${n.toString(16).toUpperCase().padStart(2, '0')}`, h4 = (n) => `$${n.toString(16).toUpperCase().padStart(4, '0')}`;
/** "(HL)" -> "the byte at HL" */
const say = (o) => (/^\(/.test(o) ? `the byte at ${o.slice(1, -1)}` : o);
const UNDOC = "not in Zilog's manual, but every Z80 of the time does it";

/**
 * One instruction from its bytes (four are always enough): { name, form, gen: the form for the list, size, does, flags,
 * t, us: [time, time when it does not jump or repeat], note, address, port, writes, extra: not in Zilog's manual }.
 * jump: how far a relative one goes from its address; op: the opcode bytes. null when bytes are missing. t: T states. us: microseconds on the CPC, whose gate array starts every memory access on one.
 */
function decode(bytes) {
  const b = [...bytes];
  if (!b.length) return null;
  let ix = null, at = 0;
  if (b[0] === 0xDD || b[0] === 0xFD) {
    ix = b[0] === 0xDD ? 'IX' : 'IY'; at = 1;
    if (b.length < 2) return null;
    if ([0xDD, 0xFD, 0xED].includes(b[1])) return stray(ix);
  }
  const op = b[at];
  let r;
  if (op === 0xCB) r = cb(b, at, ix); else if (op === 0xED) r = ed(b); else r = base(b, at, ix);
  if (!r) return b.length < 4 ? null : ix ? stray(ix) : null;
  r = { flags: '', note: '', address: null, port: null, writes: false, extra: false, gen: r.form, ...r, op: b.slice(0, at + 1 + (op === 0xCB || op === 0xED ? 1 : 0)) };
  if (ix && op === 0xCB) r.op = [b[0], 0xCB, b[3]];
  return r.size > b.length ? null : r;
}
const stray = (ix) => ({ name: 'NOP', form: '', gen: '', size: 1, does: `a prefix for ${ix} before an instruction that does not use HL: no effect`, flags: '', t: [4], us: [1], note: UNDOC, address: null, port: null, writes: false, extra: true, op: [ix === 'IX' ? 0xDD : 0xFD] });

const signed = (n) => (n > 127 ? n - 256 : n);
const plus = (ix, d) => `(${ix}${signed(d) < 0 ? '-' : '+'}${h2(Math.abs(signed(d)))})`;

/** The 256 without prefix, and those with IX or IY in the place of HL. */
function base(b, at, ix) {
  const op = b[at], x = op >> 6, y = op >> 3 & 7, z = op & 7, p = y >> 1, q = y & 1;
  const n = b[at + 1], nn = b[at + 1] + 256 * b[at + 2], hl = ix || 'HL', HL = ix ? 'IX' : 'HL', k = ix ? 4 : 0, u = ix ? 1 : 0, s = at + 1;
  const rp = p === 2 ? hl : RP[p], indexed = `(${ix}+d)`;
  // a register or (HL), as the instruction names it: with a prefix H and L are the halves, unless (IX+d) is the other side
  const reg = (i, plain) => (i === 6 ? (ix ? plus(ix, n) : '(HL)') : ix && !plain && (i === 4 || i === 5) ? ix + R[i] : R[i]);
  const half = (...i) => !!ix && i.some((v) => v === 4 || v === 5);
  const uses = ix && (x === 1 ? y === 6 || z === 6 || half(y, z) : x === 2 ? z === 6 || half(z)
    : x === 0 ? (z === 1 && (q === 1 || p === 2)) || (z === 2 && p === 2) || (z === 3 && p === 2) || (z >= 4 && z <= 6 && (y === 6 || half(y)))
      : [0xE1, 0xE3, 0xE5, 0xE9, 0xF9].includes(op));
  if (ix && (!uses || op === 0x76)) return null;
  if (x === 0) {
    if (z === 0) {
      if (y === 0) return { name: 'NOP', form: '', size: s, does: SET.NOP, t: [4], us: [1] };
      if (y === 1) return { name: 'EX', form: "AF,AF'", size: s, does: "exchanges A and the flags with A' and F'", flags: 'all', t: [4], us: [1] };
      const f = { size: 2, jump: 2 + signed(n || 0) };
      if (y === 2) return { ...f, name: 'DJNZ', form: 'target', does: SET.DJNZ, t: [13, 8], us: [4, 3] };
      if (y === 3) return { ...f, name: 'JR', form: 'target', does: 'jumps always', t: [12], us: [3] };
      return { ...f, name: 'JR', form: `${CC[y - 4]},target`, gen: 'cc,target', does: `jumps when ${WHEN[CC[y - 4]]}`, t: [12, 7], us: [3, 2] };
    }
    if (z === 1) return q ? { name: 'ADD', form: `${hl},${rp}`, gen: `${HL},rr`, size: s, does: `${hl} = ${hl} + ${rp}`, flags: 'C', t: [11 + k], us: [3 + u] }
      : { name: 'LD', form: `${rp},${h4(nn || 0)}`, gen: `${p === 2 && ix ? 'IX' : 'rr'},nn`, size: s + 2, does: `${rp} = ${h4(nn || 0)}`, address: nn, t: [10 + k], us: [3 + u] };
    if (z === 2) {
      if (p < 2) { const m = `(${RP[p]})`; return { name: 'LD', form: q ? `A,${m}` : `${m},A`, gen: q ? 'A,(BC/DE)' : '(BC/DE),A', size: 1, does: q ? `A = ${say(m)}` : `stores A at ${RP[p]}`, writes: !q, t: [7], us: [2] }; }
      const what = p === 2 ? hl : 'A', m = `(${h4(nn || 0)})`, wide = p === 2;
      return { name: 'LD', form: q ? `${what},${m}` : `${m},${what}`, gen: q ? `${wide ? HL : 'A'},(nn)` : `(nn),${wide ? HL : 'A'}`, size: s + 2, address: nn, writes: !q,
        does: q ? `loads ${what}${wide ? ', low byte first,' : ''} from ${h4(nn || 0)}` : `stores ${what}${wide ? ', low byte first,' : ''} at ${h4(nn || 0)}`, t: [wide ? 16 + k : 13], us: [wide ? 5 + u : 4] };
    }
    if (z === 3) return { name: q ? 'DEC' : 'INC', form: rp, gen: p === 2 && ix ? 'IX' : 'rr', size: s, does: `${rp} = ${rp} ${q ? '-' : '+'} 1, no flags change`, t: [6 + k], us: [2 + u] };
    if (z === 4 || z === 5) {
      const o = reg(y), m = y === 6;
      return { name: z === 4 ? 'INC' : 'DEC', form: o, gen: m ? (ix ? '(IX+d)' : '(HL)') : ix ? 'IXH/L' : 'r', size: s + (m && ix ? 1 : 0), does: m ? `${z === 4 ? 'adds 1 to' : 'takes 1 from'} ${say(o)}` : `${o} = ${o} ${z === 4 ? '+' : '-'} 1`,
        flags: 'S Z V', writes: m, extra: half(y), t: [m ? (ix ? 23 : 11) : 4 + k], us: [m ? (ix ? 6 : 3) : 1 + u] };
    }
    if (z === 6) {
      const m = y === 6, o = reg(y), v = h2((m && ix ? b[at + 2] : n) || 0);
      return { name: 'LD', form: `${o},${v}`, gen: `${m ? (ix ? '(IX+d)' : '(HL)') : ix ? 'IXH/L' : 'r'},n`, size: s + 1 + (m && ix ? 1 : 0), does: m ? `stores ${v} at ${o.slice(1, -1)}` : `${o} = ${v}`, writes: m, extra: half(y),
        t: [m ? (ix ? 19 : 10) : 7 + k], us: [m ? (ix ? 6 : 3) : 2 + u] };
    }
    const name = ['RLCA', 'RRCA', 'RLA', 'RRA', 'DAA', 'CPL', 'SCF', 'CCF'][y];
    return { name, form: '', size: 1, does: SET[name], flags: ['C', 'C', 'C', 'C', TURN, '', 'C = 1', 'C'][y], t: [4], us: [1] };
  }
  if (x === 1) {
    if (op === 0x76) return { name: 'HALT', form: '', size: 1, does: SET.HALT, t: [4], us: [1], note: 'repeats until the interrupt comes; with interrupts off it never goes on' };
    const m = y === 6 || z === 6, to = reg(y, z === 6), from = reg(z, y === 6), M = ix ? indexed.replace('IY', 'IX') : '(HL)';
    return { name: 'LD', form: `${to},${from}`, gen: m ? (y === 6 ? `${M},r` : `r,${M}`) : ix ? 'with IXH/L' : "r,r'", size: s + (m && ix ? 1 : 0), does: y === 6 ? `stores ${from} at ${to.slice(1, -1)}` : `${to} = ${say(from)}`, writes: y === 6,
      extra: !m && !!ix, t: [m ? (ix ? 19 : 7) : 4 + k], us: [m ? (ix ? 5 : 2) : 1 + u] };
  }
  const alu = (i, o, more) => {
    const v = say(o), name = ALU[i], two = i < 2 || i === 3;
    return { name, form: `${two ? 'A,' : ''}${o}`, flags: i < 4 || i === 7 ? SUM : BITS,
      does: [`A = A + ${v}`, `A = A + ${v} + carry`, `A = A - ${v}`, `A = A - ${v} - carry`, o === 'A' ? 'only sets the flags: is A 0? The carry becomes 0' : `A = A and ${v}`, o === 'A' ? 'A = 0' : `A = A exclusive-or ${v}`, o === 'A' ? 'only sets the flags: is A 0? The carry becomes 0' : `A = A or ${v}`,
        `compares A with ${v}: Z = equal, C = A is less`][i], ...more, gen: `${two ? 'A,' : ''}${more.gen}` };
  };
  if (x === 2) { const m = z === 6; return alu(y, reg(z), { gen: m ? (ix ? '(IX+d)' : '(HL)') : ix ? 'IXH/L' : 'r', size: s + (m && ix ? 1 : 0), extra: half(z), t: [m ? (ix ? 19 : 7) : 4 + k], us: [m ? (ix ? 5 : 2) : 1 + u] }); }
  const cc = CC[y], a = h4(nn || 0);
  if (z === 0) return { name: 'RET', form: cc, gen: 'cc', size: 1, does: `back from a subroutine when ${WHEN[cc]}`, t: [11, 5], us: [4, 2] };
  if (z === 1) {
    if (!q) { const o = p === 2 ? hl : RP2[p]; return { name: 'POP', form: o, gen: ix ? 'IX' : 'qq', size: s, does: `takes ${o === 'AF' ? 'A and the flags' : o} from the stack`, flags: o === 'AF' ? 'all' : '', t: [10 + k], us: [3 + u] }; }
    return [{ name: 'RET', form: '', size: 1, does: SET.RET, t: [10], us: [3] }, { name: 'EXX', form: '', size: 1, does: SET.EXX, t: [4], us: [1] },
      { name: 'JP', form: `(${hl})`, gen: `(${HL})`, size: s, does: `jumps to the address in ${hl}, not to one in the memory`, t: [4 + k], us: [1 + u] },
      { name: 'LD', form: `SP,${hl}`, gen: `SP,${HL}`, size: s, does: `stack pointer = ${hl}`, t: [6 + k], us: [2 + u] }][p];
  }
  if (z === 2) return { name: 'JP', form: `${cc},${a}`, gen: 'cc,nn', size: 3, does: `jumps when ${WHEN[cc]}`, address: nn, t: [10], us: [3] };
  if (z === 3) return [
    { name: 'JP', form: a, gen: 'nn', size: 3, does: 'jumps to the address', address: nn, t: [10], us: [3] }, null,
    { name: 'OUT', form: `(${h2(n || 0)}),A`, gen: '(n),A', size: 2, does: `writes A to port ${h2(n || 0)}; A is also the high byte of the port's address`, port: n, t: [11], us: [3] },
    { name: 'IN', form: `A,(${h2(n || 0)})`, gen: 'A,(n)', size: 2, does: `reads port ${h2(n || 0)} into A; A before is the high byte of the port's address`, port: n, t: [11], us: [3] },
    { name: 'EX', form: `(SP),${hl}`, gen: `(SP),${HL}`, size: s, does: `exchanges ${hl} with the top of the stack`, t: [19 + k], us: [6 + u] },
    { name: 'EX', form: 'DE,HL', size: 1, does: 'exchanges DE and HL', t: [4], us: [1] },
    { name: 'DI', form: '', size: 1, does: SET.DI, t: [4], us: [1] }, { name: 'EI', form: '', size: 1, does: SET.EI, t: [4], us: [1] }][y];
  if (z === 4) return { name: 'CALL', form: `${cc},${a}`, gen: 'cc,nn', size: 3, does: `calls the subroutine when ${WHEN[cc]}`, address: nn, t: [17, 10], us: [5, 3] };
  if (z === 5) {
    if (!q) { const o = p === 2 ? hl : RP2[p]; return { name: 'PUSH', form: o, gen: ix ? 'IX' : 'qq', size: s, does: `puts ${o === 'AF' ? 'A and the flags' : o} on the stack`, t: [11 + k], us: [4 + u] }; }
    return { name: 'CALL', form: a, gen: 'nn', size: 3, does: SET.CALL, address: nn, t: [17], us: [5] };
  }
  if (z === 6) return alu(y, h2(n || 0), { gen: 'n', size: 2, t: [7], us: [2] });
  return { name: 'RST', form: h2(y * 8), gen: 'p', size: 1, does: `calls the routine at ${h4(y * 8)}`, restart: y * 8, address: y * 8, t: [11], us: [4] };
}

/** Rotate, shift, and single bits. */
function cb(b, at, ix) {
  const op = ix ? b[3] : b[1];
  if (op === undefined) return null;
  const x = op >> 6, y = op >> 3 & 7, z = op & 7, m = ix || z === 6, o = ix ? plus(ix, b[2]) : R[z], v = say(o), gen = ix ? '(IX+d)' : m ? '(HL)' : 'r', size = ix ? 4 : 2;
  const copy = ix && z !== 6 && x !== 1 ? `, and copies the result to ${R[z]}` : '', extra = (ix && z !== 6) || (x === 0 && y === 6);
  const time = ix ? { t: [23], us: [7] } : m ? { t: [15], us: [4] } : { t: [8], us: [2] };
  if (x === 1) return { name: 'BIT', form: `${y},${o}`, gen: `b,${gen}`, size, does: `tests bit ${y} of ${v}: Z is 1 when it is 0`, flags: 'Z', extra, ...(ix ? { t: [20], us: [6] } : m ? { t: [12], us: [3] } : time) };
  if (x === 0) return { name: ROT[y], form: o, gen, size, does: (y === 6 ? SLL : SET[ROT[y]]) + copy, flags: TURN, writes: !!m, extra, ...time };
  return { name: x === 2 ? 'RES' : 'SET', form: `${y},${o}`, gen: `b,${gen}`, size, does: `${x === 2 ? 'clears' : 'sets'} bit ${y} of ${v}${copy}`, writes: !!m, extra, ...time };
}

/** The ones behind $ED. */
function ed(b) {
  const op = b[1];
  if (op === undefined) return null;
  const x = op >> 6, y = op >> 3 & 7, z = op & 7, p = y >> 1, q = y & 1, nn = b[2] + 256 * b[3], a = h4(nn || 0);
  if (x === 2 && y >= 4 && z < 4) {
    const name = [['LDI', 'CPI', 'INI', 'OUTI'], ['LDD', 'CPD', 'IND', 'OUTD'], ['LDIR', 'CPIR', 'INIR', 'OTIR'], ['LDDR', 'CPDR', 'INDR', 'OTDR']][y - 4][z], once = z === 1 ? 4 : 5;
    const flags = ['V: 0 when BC is 0', 'S Z V: Z = found, V: 0 when BC is 0', 'Z: 1 when B is 0', 'Z: 1 when B is 0'][z];
    return { name, form: '', size: 2, does: SET[name], flags: y > 5 ? ['V = 0', 'S Z V: Z = found, V: 0 when BC is 0', 'Z = 1', 'Z = 1'][z] : flags, writes: false, ...(y > 5 ? { t: [21, 16], us: [6, once], repeats: true } : { t: [16], us: [once] }) };
  }
  const nothing = { name: 'NOP', form: '', size: 2, does: 'no instruction: does nothing', t: [8], us: [2], note: UNDOC, extra: true };
  if (x !== 1) return nothing;
  if (z === 0) return y === 6 ? { name: 'IN', form: 'F,(C)', size: 2, does: 'reads port BC only for the flags', flags: 'S Z P', t: [12], us: [4], extra: true } : { name: 'IN', form: `${R[y]},(C)`, gen: 'r,(C)', size: 2, does: `reads port BC into ${R[y]}`, flags: 'S Z P', t: [12], us: [4] };
  if (z === 1) return y === 6 ? { name: 'OUT', form: '(C),0', size: 2, does: 'writes 0 to port BC', t: [12], us: [4], note: 'a CMOS Z80 writes $FF', extra: true } : { name: 'OUT', form: `(C),${R[y]}`, gen: '(C),r', size: 2, does: `writes ${R[y]} to port BC`, t: [12], us: [4] };
  if (z === 2) return { name: q ? 'ADC' : 'SBC', form: `HL,${RP[p]}`, gen: 'HL,rr', size: 2, does: `HL = HL ${q ? '+' : '-'} ${RP[p]} ${q ? '+' : '-'} carry`, flags: SUM, t: [15], us: [4] };
  if (z === 3) return { name: 'LD', form: q ? `${RP[p]},(${a})` : `(${a}),${RP[p]}`, gen: q ? 'rr,(nn)' : '(nn),rr', size: 4, address: nn, writes: !q, does: q ? `loads ${RP[p]}, low byte first, from ${a}` : `stores ${RP[p]}, low byte first, at ${a}`, t: [20], us: [6],
    note: p === 2 ? 'the same without $ED is shorter' : '' };
  if (z === 4) return { name: 'NEG', form: '', size: 2, does: SET.NEG, flags: SUM, t: [8], us: [2], extra: y !== 0 };
  if (z === 5) return { name: y === 1 ? 'RETI' : 'RETN', form: '', size: 2, does: y === 1 ? SET.RETI : SET.RETN, t: [14], us: [4], extra: y > 1, note: 'the interrupts are allowed or off as before the interrupt' };
  if (z === 6) { const m = [0, 0, 1, 2][y & 3]; return { name: 'IM', form: String(m), gen: 'm', size: 2, does: ['interrupt mode 0: the device gives the instruction', 'interrupt mode 1: every interrupt calls $0038', 'interrupt mode 2: the address comes from a table at I * 256'][m], t: [8], us: [2], extra: y > 3 || y === 1 }; }
  return [{ name: 'LD', form: 'I,A', size: 2, does: 'I = A: the page of the table for interrupt mode 2', t: [9], us: [3] }, { name: 'LD', form: 'R,A', size: 2, does: 'R = A: the counter that refreshes the memory', t: [9], us: [3] },
    { name: 'LD', form: 'A,I', size: 2, does: 'A = I', flags: 'S Z, V = interrupts allowed', t: [9], us: [3] }, { name: 'LD', form: 'A,R', size: 2, does: 'A = R: a counter, good for random numbers', flags: 'S Z, V = interrupts allowed', t: [9], us: [3] },
    { name: 'RRD', form: '', size: 2, does: SET.RRD, flags: 'S Z P', writes: true, t: [18], us: [5] }, { name: 'RLD', form: '', size: 2, does: SET.RLD, flags: 'S Z P', writes: true, t: [18], us: [5] }, nothing, nothing][y];
}

const knows = (cpu) => String(cpu) === 'Z80';
const isCpc = (machine) => machine === 'cpc';

/** "7 T states", on the CPC "2 µs (7 T states)"; two times: when it jumps or repeats, and else. */
function timeText(r, machine) {
  const one = (i) => (isCpc(machine) ? `${r.us[i]} µs (${r.t[i]} T states)` : `${r.t[i]} T states`);
  if (r.t.length < 2) return one(0);
  return r.repeats ? `${one(0)} each time round, ${one(1)} the last time` : `${one(0)} when it ${{ RET: 'returns', CALL: 'calls' }[r.name] || 'jumps'}, else ${one(1)}`;
}

/** An instruction from its bytes, for the line under the listing: as cpu6502.describe, with port and restart; null when bytes are missing. */
function describe(cpu, bytes, machine) {
  const r = knows(cpu) && bytes ? decode(bytes) : null;
  if (!r) return null;
  const notes = [r.note, r.extra && r.note !== UNDOC && !/CMOS/.test(r.note) ? UNDOC : ''];
  if (isCpc(machine) && r.port !== null) notes.push('the chips of the CPC look at the high byte');
  if (isCpc(machine) && /\(C\)/.test(r.form)) notes.push('B selects the chip');
  if (isCpc(machine) && /^(IN[ID]R?|OUT[ID]|OT[ID]R)$/.test(r.name)) notes.push('B is the counter and also selects the chip');
  return { name: r.name, form: r.form, does: r.does, flags: r.flags, cycles: timeText(r, machine), note: notes.filter(Boolean).join('; '), address: r.address, writes: r.writes, port: r.port, restart: r.restart === undefined ? null : r.restart };
}

/** Every instruction of Zilog's manual once: [bytes], the IY ones left out (they are the IX ones with $FD). */
function* all() {
  for (let i = 0; i < 256; i++) if (![0xCB, 0xDD, 0xED, 0xFD].includes(i)) yield [i, 1, 1, 1];
  for (let i = 0; i < 256; i++) yield [0xCB, i, 1, 1];
  for (let i = 0; i < 256; i++) yield [0xED, i, 1, 1];
  for (let i = 0; i < 256; i++) if (![0xCB, 0xDD, 0xED, 0xFD].includes(i)) yield [0xDD, i, 1, 1];
  for (let i = 0; i < 256; i++) yield [0xDD, 0xCB, 1, i];
}

/** The instruction set for a list, as cpu6502.list: one line for all registers of a form ("r,r'", "$40..."), its opcodes in "all". */
function list(cpu, machine) {
  const by = new Map(), hx = (op) => op.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  for (const b of all()) {
    const r = decode(b);
    if (!r || r.extra) continue;
    if (!by.has(r.name)) by.set(r.name, { name: r.name, does: SET[r.name], flags: '', isNew: false, forms: new Map() });
    const e = by.get(r.name), form = r.gen, time = (isCpc(machine) ? r.us : r.t).join('/');
    if (r.flags.length > e.flags.length) e.flags = r.flags;
    if (!e.forms.has(form)) e.forms.set(form, { form, cycles: time, note: r.note, ops: [] });
    e.forms.get(form).ops.push(hx(r.op));
  }
  return [...by.values()].map((e) => ({ ...e, flags: FLAGS[e.name] || e.flags, forms: [...e.forms.values()].map((f) => ({ form: f.form, cycles: f.cycles, note: f.note, op: `$${f.ops[0]}${f.ops.length > 1 ? '..' : ''}`, all: f.ops.map((o) => `$${o}`).join(', ') })) }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

const page = (machine) => ({ find: 'LDIR, carry, stack, $ED B0, (HL)',
  legend: `Time in ${isCpc(machine) ? 'microseconds: the gate array lets every memory access begin on one' : 'T states, 3.5 million a second'}. 12/7: when it jumps or repeats / when not. r: a register, rr: BC DE HL SP, qq: BC DE HL AF, cc: a condition, n: a byte, nn: two bytes. .. = one opcode for each register: point at it. IY: the same with $FD for $DD. H and N, two more flags, serve only DAA.` });

module.exports = { knows, decode, describe, list, page, SET };
