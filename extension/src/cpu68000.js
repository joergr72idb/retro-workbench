// The 68000 (Atari ST, Amiga) and the 68008 (QL) for the inspector's help: what an instruction does, its flags and its time,
// from its bytes. Source: Motorola's M68000 Programmer's Reference Manual, 4th edition (instructions PDF p. 87-198, times of the
// 68000 p. 207-215, of the 68008 p. 217-225). Compared, for every opcode, with sQLux (times of both), FS-UAE's table68k (which
// opcodes there are, flags), GNU objdump and the kits' m68kdis.py (names, operands, sizes). No VS Code in here.
'use strict';

const B = 0, W = 1, L = 2, SZ = ['B', 'W', 'L'], STEP = [1, 2, 4], WORD = ['byte', 'word', 'long word'];
const CC = ['T', 'F', 'HI', 'LS', 'CC', 'CS', 'NE', 'EQ', 'VC', 'VS', 'PL', 'MI', 'GE', 'LT', 'GT', 'LE'];
// after CMP x,y the condition speaks about y: BHI jumps when y is higher than x
const WHEN = ['always', 'never', 'C and Z are 0: higher, without sign', 'C or Z is 1: lower or the same, without sign', 'C is 0: higher or the same, without sign', 'C is 1: lower, without sign',
  'Z is 0: not equal, or not zero', 'Z is 1: equal, or zero', 'V is 0: no overflow', 'V is 1: overflow', 'N is 0: plus or zero', 'N is 1: minus',
  'N = V: greater or equal, with sign', 'N is not V: less, with sign', 'N = V and Z is 0: greater, with sign', 'Z is 1 or N is not V: less or equal, with sign'];
const SUM = 'X N Z V C', LOGIC = 'N Z, V = 0, C = 0', TURN = 'X N Z C, V = 0', ALL = 'all: X N Z V C';

// what the whole instruction does, for the list
const SET = {
  ABCD: 'adds two bytes of BCD digits and X', ADD: 'adds the first to the second', ADDA: 'adds to an address register, no flags change', ADDI: 'adds a number', ADDQ: 'adds 1 to 8: short and fast', ADDX: 'adds with X: numbers longer than 32 bits',
  AND: 'keeps only the bits that are 1 in both', ANDI: 'keeps only the bits that are 1 in the number', ASL: 'shifts left: x 2 for each place; V = the sign changed on the way', ASR: 'shifts right, the sign stays: / 2 for each place',
  BCHG: 'tests a bit, then turns it over', BCLR: 'tests a bit, then clears it', BRA: 'jumps always, from here on', BSET: 'tests a bit, then sets it', BSR: 'calls a subroutine near here', BTST: 'tests a bit: Z is 1 when it is 0',
  CHK: 'compares a register with 0 and an upper limit; outside: exception', CLR: 'sets to 0', CMP: 'compares: second - first, only the flags change', CMPA: 'compares an address register, always 32 bits', CMPI: 'compares with a number', CMPM: 'compares two places in memory and goes on',
  DBcc: 'end of a loop: goes on when the condition holds; else counts the word down and jumps until it is -1. DBRA: only counts', DIVS: '32 / 16 bits with sign: result in the low word, the rest in the high word', DIVU: '32 / 16 bits without sign: result in the low word, the rest in the high word',
  EOR: 'turns over the bits that are 1 in the first', EORI: 'turns over the bits that are 1 in the number', EXG: 'exchanges two registers, 32 bits', EXT: 'makes a byte a word (.W) or a word a long word (.L), with its sign', ILLEGAL: 'always the exception "illegal instruction"',
  JMP: 'jumps to an address', JSR: 'calls a subroutine: the way back goes on the stack', LEA: 'calculates an address, reads nothing there', LINK: 'begins a function: saves a register, points it to the stack, makes room for local variables',
  LSL: 'shifts left, 0 comes in', LSR: 'shifts right, 0 comes in', MOVE: 'copies the first to the second', MOVEA: 'loads an address register, no flags change; a word gets its sign to 32 bits', MOVEM: 'several registers to or from memory at once', MOVEP: 'moves a register in bytes to every second address, for 8 bit chips',
  MOVEQ: 'loads -128 to 127, all 32 bits: short and fast', MULS: '16 x 16 bits with sign, 32 bits result', MULU: '16 x 16 bits without sign, 32 bits result', NBCD: '0 - a byte of BCD digits - X', NEG: '0 - value: the other sign', NEGX: '0 - value - X', NOP: 'does nothing', NOT: 'turns over all bits',
  OR: 'sets the bits that are 1 in the first', ORI: 'sets the bits that are 1 in the number', PEA: 'puts an address on the stack', RESET: 'resets the chips around, not the CPU', ROL: 'turns left: the top bit comes in at the bottom', ROR: 'turns right: the lowest bit comes in at the top', ROXL: 'turns left through X', ROXR: 'turns right through X',
  RTE: 'returns from an exception or interrupt', RTR: 'takes the flags from the stack, then returns', RTS: 'returns from a subroutine', SBCD: 'subtracts two bytes of BCD digits and X', Scc: 'sets a byte to $FF when the condition holds, else to 0', STOP: 'loads the status register and waits for an interrupt',
  SUB: 'subtracts the first from the second', SUBA: 'subtracts from an address register, no flags change', SUBI: 'subtracts a number', SUBQ: 'subtracts 1 to 8: short and fast', SUBX: 'subtracts with X: numbers longer than 32 bits', SWAP: 'exchanges the two words of a register',
  TAS: 'tests a byte, then sets its bit 7', TRAP: 'calls the system: exception 32 + number', TRAPV: 'exception when V is 1', TST: 'compares with 0', UNLK: 'ends a function: gives the room back and the register',
};

const hx = (n) => (n > 9 ? `$${n.toString(16).toUpperCase()}` : String(n));
const h4 = (n) => `$${n.toString(16).toUpperCase().padStart(4, '0')}`;
const signed = (n) => (n < 0 ? `-${hx(-n)}` : hx(n));
const plus = (n) => (n === 0 ? '' : n < 0 ? ` - ${hx(-n)}` : ` + ${hx(n)}`);
const an = (r) => (r === 7 ? 'SP' : `A${r}`);
const s8 = (n) => (n & 0x80 ? n - 0x100 : n), s16 = (n) => (n & 0x8000 ? n - 0x10000 : n);

/** The registers of MOVEM's mask: "D2-D7/A2". */
function registers(mask, back) {
  const on = (i) => mask >> (back ? 15 - i : i) & 1, out = [];
  for (let i = 0; i < 16; i++) {
    if (!on(i)) continue;
    let j = i;
    while (j < 15 && on(j + 1) && j + 1 >> 3 === i >> 3) j++;
    const n = (k) => (k < 8 ? `D${k}` : `A${k - 8}`);
    out.push(i === j ? n(i) : `${n(i)}-${n(j)}`);
    i = j;
  }
  return out.join('/') || 'nothing';
}

/** Reads the instruction's words and counts its time: inner clocks, and the bus of the 68000 (16 bits) and the 68008 (8 bits). */
class Reader {
  constructor(bytes, at) { Object.assign(this, { bytes, at, p: 0, short: false, inner: 0, wide: 0, small: 0 }); }
  word() {
    const [a, b] = [this.bytes[this.p], this.bytes[this.p + 1]];
    this.p += 2;
    if (a === undefined || b === undefined) { this.short = true; return 0; }
    return a * 256 + b;
  }
  long() { return this.word() * 65536 + this.word(); }
  number(s) { return s === L ? this.long() : s === W ? this.word() : this.word() & 0xFF; }
  fetch(n = 1) { this.wide += n; this.small += 2 * n; }                                   // words of the program
  bus(s, n = 1) { this.wide += (s === L ? 2 : 1) * n; this.small += STEP[s] * n; }        // data
  think(n) { this.inner += n; }

  /** An operand; undefined for the ones there are not. form: as written, value: in words, place: its address in words. */
  ea(mode, reg, s) {
    const m = mode < 7 ? ['dn', 'an', 'ai', 'pi', 'pd', 'd16', 'd8x'][mode] : ['aw', 'al', 'pc16', 'pc8x', 'imm'][reg];
    if (!m) return undefined;
    const o = { m, reg, s, ext: 0, addr: null, side: '', mem: true, note: '' }, step = s === B && reg === 7 ? 2 : STEP[s];
    const here = this.p, target = (d) => (this.at === null || this.at === undefined ? null : this.at + here + d);
    const index = (base) => {
      const x = this.word(), i = `${x & 0x8000 ? 'A' : 'D'}${x >> 12 & 7}.${x & 0x800 ? 'L' : 'W'}`;
      o.ext = 1;
      return { d: s8(x & 0xFF), i, form: (d) => `${d}(${base},${i})` };
    };
    if (m === 'dn' || m === 'an') { o.mem = false; o.form = `${m === 'dn' ? 'D' : 'A'}${reg}`; o.value = `${m === 'dn' ? o.form : an(reg)}${s === L ? '' : `.${SZ[s]}`}`; return o; }
    if (m === 'imm') { const v = this.number(s); o.mem = false; o.ext = s === L ? 2 : 1; o.form = `#${hx(v)}`; o.value = hx(v); o.v = v; return o; }
    if (m === 'ai') { o.form = `(A${reg})`; o.place = an(reg); }
    if (m === 'pi') { o.form = `(A${reg})+`; o.place = an(reg); o.side = `then ${an(reg)} + ${step}`; }
    if (m === 'pd') { o.form = `-(A${reg})`; o.place = an(reg); o.side = `first ${an(reg)} - ${step}`; }
    if (m === 'd16') { const d = s16(this.word()); o.ext = 1; o.d = d; o.form = `${signed(d)}(A${reg})`; o.place = an(reg) + plus(d); }
    if (m === 'd8x') { const x = index(`A${reg}`); o.form = x.form(signed(x.d)); o.place = `${an(reg)} + ${x.i}${plus(x.d)}`; }
    if (m === 'aw') { const v = this.word(); o.ext = 1; o.addr = v & 0x8000 ? 0xFFFF0000 + v : v; o.form = `${h4(o.addr)}.W`; o.place = h4(o.addr); }
    if (m === 'al') { o.addr = this.long(); o.ext = 2; o.form = h4(o.addr); o.place = o.form; }
    if (m === 'pc16') { const d = s16(this.word()), t = target(d); o.ext = 1; o.addr = t; o.near = true; o.form = `${t === null ? signed(d) : h4(t)}(PC)`; o.place = t === null ? `PC${plus(d)}` : h4(t); }
    if (m === 'pc8x') { const x = index('PC'), t = target(x.d); o.form = x.form(t === null ? signed(x.d) : h4(t)); o.place = `${t === null ? `PC${plus(x.d)}` : h4(t)} + ${x.i}`; }
    o.value = `the ${WORD[s]} at ${o.place}`;
    return o;
  }
  /** The time to find an operand, and to read it. */
  find(o) { this.fetch(o.ext); this.think({ pd: 2, d8x: 2, pc8x: 2 }[o.m] || 0); }
  read(o) { this.find(o); if (o.mem) this.bus(o.s); return o; }
}

const data = (o) => o && o.m !== 'an', memory = (o) => o && o.mem && !o.m.startsWith('pc'), alter = (o) => memory(o) || (o && o.m === 'dn');
const control = (o) => o && ['ai', 'd16', 'd8x', 'aw', 'al', 'pc16', 'pc8x'].includes(o.m);
const G = (o) => (o.m === 'dn' ? 'Dn' : o.m === 'an' ? 'An' : o.m === 'imm' ? '#n' : 'ea');
const side = (...o) => o.map((x) => (x && x.side ? `; ${x.side}` : '')).join('');
const what = (o) => ({ address: o.addr });

/** An instruction from its bytes (up to 10), at its address: { name, form, gen, s, size, does, flags, t, ... }; null when bytes are missing, name '' for what is no instruction. */
function decode(bytes, at = null, cpu = '68000') {
  const c = new Reader(bytes, at), op = c.word(), r = !c.short && instruction(c, op);
  if (c.short) return null;
  if (!r) return { name: '', form: '', gen: '', s: null, size: 2, op, does: 'no instruction of the 68000: data, or the exception "illegal instruction"', flags: '', t: [], note: '', address: null, writes: false, call: null };
  const t = (x) => x.inner + 4 * (cpu === '68008' ? x.small : x.wide);
  return { s: null, gen: '', form: '', flags: '', note: '', address: null, writes: false, call: null, ...r, op, size: c.p, t: (r.ways || [[0, 0]]).map(([inner, words]) => t({ inner: c.inner + inner, wide: c.wide + words, small: c.small + 2 * words })) };
}

function instruction(c, op) {
  const line = op >> 12, x = op >> 9 & 7, mode = op >> 3 & 7, reg = op & 7, m3 = op >> 6 & 7, s = op >> 6 & 3, D = `D${x}`;
  const dn = (r, z) => ({ m: 'dn', reg: r, s: z, mem: false, form: `D${r}`, value: `D${r}${z === L ? '' : `.${SZ[z]}`}`, side: '', ext: 0, addr: null });
  /** Two operands: reads the first, changes the second. */
  const two = (name, a, b, does, more = {}) => ({ name, s: b.s, form: `${a.form},${b.form}`, gen: `${G(a)},${G(b)}`, does: does + side(a, b), flags: SUM, writes: b.mem, address: b.addr ?? a.addr, ...more });
  const change = (o) => { c.read(o); if (o.mem) c.bus(o.s); };
  c.fetch();

  if (line === 0) {
    if (op & 0x100 && mode === 1) {                                                       // MOVEP
      const long = op & 0x40, d = s16(c.word()), place = `${an(reg)}${plus(d)}`, mem = `${signed(d)}(A${reg})`, out = op & 0x80;
      c.fetch(); c.bus(B, long ? 4 : 2);
      return { name: 'MOVEP', s: long ? L : W, form: out ? `${D},${mem}` : `${mem},${D}`, gen: out ? 'Dn,d(An)' : 'd(An),Dn', writes: !!out, does: `${out ? `writes ${D}` : `loads ${D}`}${long ? '' : '.W'} in bytes, ${out ? 'to' : 'from'} ${place} and every second address after it` };
    }
    if (op & 0x100 || x === 4) {                                                          // single bits
      const own = op & 0x100, n = own ? 0 : c.word() & 0xFF, name = ['BTST', 'BCHG', 'BCLR', 'BSET'][s], o = c.ea(mode, reg, mode ? B : L);
      if (!(s ? alter(o) : data(o)) || (!own && !s && o.m === 'imm')) return null;
      if (!own) c.fetch();
      if (o.mem || o.m === 'imm') { c.read(o); if (s) c.bus(B); } else c.think([2, 4, 6, 4][s]);
      const bit = own ? `bit ${D} (mod ${o.m === 'dn' ? 32 : 8})` : `bit ${n % (o.m === 'dn' ? 32 : 8)}`;
      return { name, form: `${own ? D : `#${n}`},${o.form}`, gen: `${own ? 'Dn' : '#n'},${G(o)}`, does: `tests ${bit} of ${o.m === 'dn' ? o.form : o.value}: Z is 1 when it is 0${['', ', then turns it over', ', then clears it', ', then sets it'][s]}${side(o)}`, flags: 'Z', writes: s > 0 && o.mem, ...what(o), most: s > 0 && o.m === 'dn' };
    }
    const name = ['ORI', 'ANDI', 'SUBI', 'ADDI', '', 'EORI', 'CMPI'][x];
    if (!name || s === 3) return null;
    if ((op & 0x3F) === 0x3C) {                                                           // to the flags
      if (s === L || ![0, 1, 5].includes(x)) return null;
      const v = c.number(s), to = s ? 'SR' : 'CCR';
      c.fetch(2); c.think(8);
      return { name, form: `#${hx(v)},${to}`, gen: `#n,${to}`, does: `${x === 1 ? 'keeps only the bits of' : x ? 'turns over the bits of' : 'sets the bits of'} ${hx(v)} in ${s ? 'the status register' : 'the flags'}`, flags: ALL, super: s === W };
    }
    const v = c.number(s), o = c.ea(mode, reg, s), n = { form: `#${hx(v)}`, value: hx(v), m: 'imm', side: '', addr: null };
    if (!alter(o)) return null;
    c.fetch(s === L ? 2 : 1);
    if (x === 6) { c.read(o); if (!o.mem && s === L) c.think(2); } else { change(o); if (!o.mem && s === L) c.think(4); }
    return two(name, n, o, dyadic(name.slice(0, -1), n, o), { flags: x === 6 ? 'N Z V C' : x === 2 || x === 3 ? SUM : LOGIC, writes: o.mem && x !== 6 });
  }

  if (line < 4) {                                                                         // MOVE, MOVEA
    const z = [0, B, L, W][line], a = c.ea(mode, reg, z);
    if (!a || (a.m === 'an' && z === B)) return null;
    c.read(a);
    if (m3 === 1) {
      if (z === B) return null;
      return { name: 'MOVEA', s: z, form: `${a.form},A${x}`, gen: `${G(a)},An`, does: `${a.m === 'pi' && reg === 7 ? `takes ${an(x)} from the stack` : `${an(x)} = ${a.value}`}${z === W ? ', with its sign to 32 bits' : ''}${a.m === 'pi' && reg === 7 ? '' : side(a)}`, ...what(a) };
    }
    const b = c.ea(m3, x, z);
    if (!alter(b)) return null;
    c.fetch(b.ext);
    if (b.mem) c.bus(z);
    if (b.m === 'd8x') c.think(2);
    const push = b.m === 'pd' && x === 7, pull = a.m === 'pi' && reg === 7;
    return two('MOVE', a, b, push ? `puts ${a.value} on the stack` : pull ? `takes ${b.value} from the stack` : `copies ${a.value} to ${b.value}`, { flags: LOGIC, ...(push || pull ? { does: `${push ? `puts ${a.value} on the stack` : `takes ${b.value} from the stack`}${side(push ? a : b)}` } : {}) });
  }

  if (line === 4) return line4(c, op);

  if (line === 5) {
    if (s === 3) {
      const cc = op >> 8 & 15;
      if (mode === 1) {                                                                   // DBcc: the condition ends the loop; else counts, and jumps until -1
        const to = jump(c, s16(c.word()));
        return { name: cc === 1 ? 'DBRA' : `DB${CC[cc]}`, form: `D${reg},${to}`, gen: 'Dn,addr', does: `${cc === 1 ? '' : cc ? `goes on when ${WHEN[cc]}; else ` : 'goes on, does nothing: '}D${reg}.W - 1, jumps to ${to} until it is -1`,
          ways: cc === 0 ? [[4, 1]] : cc === 1 ? [[2, 1], [2, 2]] : [[2, 1], [2, 2], [4, 1]], when: cc === 0 ? [''] : ['when it jumps', 'when the count ends', 'when the condition ends it'], target: true };
      }
      const o = c.ea(mode, reg, B);
      if (!alter(o)) return null;
      if (o.mem) change(o);
      return { name: `S${CC[cc]}`, form: o.form, gen: G(o), does: `sets ${o.value} to ${cc === 0 ? '$FF' : cc === 1 ? '0' : `$FF when ${WHEN[cc]}; else to 0`}${side(o)}`, writes: o.mem, ...what(o), ...(o.mem || cc === 1 ? {} : cc === 0 ? { ways: [[2, 0]] } : { ways: [[2, 0], [0, 0]], when: ['when it is so', 'else'] }) };
    }
    const o = c.ea(mode, reg, s), q = x || 8, name = op & 0x100 ? 'SUBQ' : 'ADDQ';
    if (!o || !(alter(o) || (o.m === 'an' && s !== B))) return null;
    change(o);
    if (!o.mem && (s === L || o.m === 'an')) c.think(4);
    return { name, s, form: `#${q},${o.form}`, gen: `#q,${G(o)}`, does: `${op & 0x100 ? `subtracts ${q} from` : `adds ${q} to`} ${o.m === 'an' ? an(reg) : o.value}${side(o)}`, flags: o.m === 'an' ? '' : SUM, writes: o.mem, ...what(o), note: o.m === 'an' && s === W ? 'the whole register changes, also with .W' : '' };
  }

  if (line === 6) {                                                                       // Bcc
    const cc = op >> 8 & 15, long = !(op & 0xFF), to = jump(c, long ? s16(c.word()) : s8(op & 0xFF), 2), z = long ? W : B;
    const base = { s: z, form: to, gen: 'addr', target: true };
    if (cc === 0) { c.fetch(); c.think(2); return { ...base, name: 'BRA', does: `jumps to ${to}` }; }
    if (cc === 1) { c.fetch(); c.think(2); c.bus(L); return { ...base, name: 'BSR', does: `calls the subroutine at ${to}: the way back goes on the stack` }; }
    return { ...base, name: `B${CC[cc]}`, does: `jumps to ${to} when ${WHEN[cc]}`, ways: [[2, 1], [4, long ? 1 : 0]], when: ['when it jumps', 'else'] };
  }

  if (line === 7) {
    if (op & 0x100) return null;
    const v = s8(op & 0xFF);
    return { name: 'MOVEQ', form: `#${signed(v)},${D}`, gen: '#n,Dn', does: `${D} = ${signed(v)}, all 32 bits`, flags: LOGIC };
  }

  if (line === 8 || line === 12) {
    if (m3 === 3 || m3 === 7) {                                                           // MUL, DIV
      const o = c.ea(mode, reg, W), sign = m3 === 7, div = line === 8;
      if (!data(o)) return null;
      c.read(o);
      c.think(div ? (sign ? 154 : 136) : 66);
      return { name: `${div ? 'DIV' : 'MUL'}${sign ? 'S' : 'U'}`, form: `${o.form},${D}`, gen: `${G(o)},Dn`, ...what(o), most: true, flags: div ? 'N Z V, C = 0' : LOGIC,
        does: `${div ? `${D} / ${o.value}: result to the low word, rest to the high word` : `${D} = ${D}.W x ${o.value}, 32 bits`}, ${sign ? 'with' : 'without'} sign${side(o)}`, note: div ? 'V = 1: the result does not fit, nothing changed. By 0: an exception' : '' };
    }
    if (m3 === 4 && mode < 2) return decimal(c, line === 12 ? 'ABCD' : 'SBCD', x, reg, mode, B);
    if (line === 12 && m3 > 4 && mode < 2) {
      const a = m3 === 5 && mode === 1 ? `A${x}` : D, b = mode ? `A${reg}` : `D${reg}`;
      if (m3 === 6 && !mode) return null;
      c.think(2);
      return { name: 'EXG', form: `${a},${b}`, gen: 'Rn,Rn', does: `exchanges ${a} and ${b}, 32 bits` };
    }
    return arithmetic(c, line === 8 ? 'OR' : 'AND', x, m3, mode, reg, two, change, dn);
  }

  if (line === 9 || line === 13) {
    const name = line === 9 ? 'SUB' : 'ADD';
    if (m3 === 3 || m3 === 7) return address(c, name, x, m3, mode, reg);
    if (m3 > 3 && mode < 2) return decimal(c, `${name}X`, x, reg, mode, s);
    return arithmetic(c, name, x, m3, mode, reg, two, change, dn);
  }

  if (line === 11) {
    if (m3 === 3 || m3 === 7) return address(c, 'CMP', x, m3, mode, reg);
    if (m3 < 3) return arithmetic(c, 'CMP', x, m3, mode, reg, two, change, dn);
    if (mode === 1) {
      c.bus(s, 2);
      return { name: 'CMPM', s, form: `(A${reg})+,(A${x})+`, gen: '(An)+,(An)+', does: `compares the ${WORD[s]} at ${an(x)} with the one at ${an(reg)}; then both + ${STEP[s]}`, flags: 'N Z V C' };
    }
    const o = c.ea(mode, reg, s);
    if (!alter(o)) return null;
    change(o);
    if (!o.mem && s === L) c.think(4);
    return two('EOR', dn(x, s), o, dyadic('EOR', dn(x, s), o), { flags: LOGIC });
  }

  if (line === 14) {                                                                      // shifts
    const left = op & 0x100, k = s === 3 ? x : op >> 3 & 3, name = `${['AS', 'LS', 'ROX', 'RO'][k & 3]}${left ? 'L' : 'R'}`, z = s === 3 ? W : s;
    if (s === 3 && x > 3) return null;
    const o = s === 3 ? c.ea(mode, reg, W) : dn(reg, s), n = s === 3 ? 1 : x || 8, by = s !== 3 && op & 0x20;
    if (s === 3 && !memory(o)) return null;
    if (s === 3) change(o); else c.think((s === L ? 4 : 2) + (by ? 0 : 2 * n));
    const how = [left ? 'left, 0 comes in' : 'right, the sign stays', `${left ? 'left' : 'right'}, 0 comes in`, `${left ? 'left' : 'right'} through X`, `${left ? 'left' : 'right'} in a circle`][k & 3];
    return { name, s: z, form: s === 3 ? o.form : `${by ? D : `#${n}`},${o.form}`, gen: s === 3 ? 'ea' : by ? 'Dn,Dn' : '#q,Dn', does: `${k & 2 ? 'turns' : 'shifts'} ${o.value} ${how}, by ${by ? `${D} (mod 64)` : n}${side(o)}`, flags: name === 'ASL' ? SUM : k === 3 ? 'N Z C, V = 0' : TURN,
      writes: o.mem, ...what(o), per: by ? 2 : 0 };
  }

  if (line === 10) { c.fetch(); c.think(6); c.bus(L, 2); c.bus(W); return { name: 'LINE-A', form: h4(op), gen: '$Axxx', does: 'no instruction: calls the exception "line A" ($0028)', call: 'LINE-A' }; }
  c.fetch(); c.think(6); c.bus(L, 2); c.bus(W);
  return { name: 'LINE-F', form: h4(op), gen: '$Fxxx', does: 'no instruction: calls the exception "line F" ($002C)', call: 'LINE-F' };
}

/** The target of a jump over d bytes, counted from the word behind the opcode. */
function jump(c, d) { return c.at === null || c.at === undefined ? `PC${plus(d)}` : h4(c.at + 2 + d >>> 0); }

/** What ADD, SUB, AND, OR, EOR and CMP do with a and b. */
function dyadic(name, a, b) {
  return { ADD: `adds ${a.value} to ${b.value}`, SUB: `subtracts ${a.value} from ${b.value}`, AND: `keeps only the bits of ${a.value} in ${b.value}`, OR: `sets the bits of ${a.value} in ${b.value}`,
    EOR: `turns over the bits of ${a.value} in ${b.value}`, CMP: `compares ${b.value} with ${a.value}: only the flags change` }[name];
}

/** ADD, SUB, AND, OR, CMP between a data register and an operand. */
function arithmetic(c, name, x, m3, mode, reg, two, change, dn) {
  const s = m3 & 3, o = c.ea(mode, reg, s), d = dn(x, s), logic = name === 'AND' || name === 'OR';
  if (!o || s === 3) return null;
  if (m3 > 3) {
    if (!memory(o)) return null;
    change(o);
    return two(name, d, o, dyadic(name, d, o), { flags: logic ? LOGIC : SUM });
  }
  if (o.m === 'an' && (logic || s === B)) return null;
  c.read(o);
  if (s === L) c.think(name !== 'CMP' && !o.mem ? 4 : 2);
  return two(name, o, d, dyadic(name, o, d), { flags: logic ? LOGIC : name === 'CMP' ? 'N Z V C' : SUM });
}

/** ADDA, SUBA, CMPA. */
function address(c, name, x, m3, mode, reg) {
  const s = m3 === 3 ? W : L, o = c.ea(mode, reg, s), sign = s === W ? ', with its sign to 32 bits' : '', cmp = name === 'CMP';
  if (!o) return null;
  c.read(o);
  c.think(cmp ? 2 : s === W || !o.mem ? 4 : 2);
  return { name: `${name}A`, s, form: `${o.form},A${x}`, gen: `${G(o)},An`, does: `${cmp ? `compares ${an(x)} with ${o.value}` : name === 'ADD' ? `adds ${o.value} to ${an(x)}` : `subtracts ${o.value} from ${an(x)}`}${sign}${side(o)}`, flags: cmp ? 'N Z V C' : '', ...what(o) };
}

/** ABCD, SBCD, ADDX, SUBX: two registers, or two places in memory from the end on. */
function decimal(c, name, x, reg, mode, s) {
  const add = name.startsWith('A'), bcd = name.endsWith('BCD');
  if (mode) { c.think(2); c.bus(s, 3); } else if (bcd) c.think(2); else if (s === L) c.think(4);
  const a = mode ? `the ${WORD[s]} at ${an(reg)}` : `D${reg}${s === L ? '' : `.${SZ[s]}`}`, b = mode ? `the one at ${an(x)}` : `D${x}${s === L ? '' : `.${SZ[s]}`}`;
  return { name, s: bcd ? null : s, form: mode ? `-(A${reg}),-(A${x})` : `D${reg},D${x}`, gen: mode ? '-(An),-(An)' : 'Dn,Dn', does: `${add ? `adds ${a} and X to ${b}` : `subtracts ${a} and X from ${b}`}${bcd ? ', as two decimal digits' : ''}${mode ? `; first both - ${STEP[s]}` : ''}`,
    flags: bcd ? 'X Z C' : SUM, writes: !!mode, note: 'Z only goes to 0, never to 1: set it before the first one' };
}

/** The opcodes $4xxx. */
function line4(c, op) {
  const mode = op >> 3 & 7, reg = op & 7, s = op >> 6 & 3, x = op >> 9 & 7, change = (o) => { c.read(o); if (o.mem) c.bus(o.s); };
  const plain = { 0x4AFC: ['ILLEGAL', 6, 1], 0x4E70: ['RESET', 128, 0], 0x4E71: ['NOP', 0, 0], 0x4E72: ['STOP', 4, -1], 0x4E73: ['RTE', 0, 1], 0x4E75: ['RTS', 0, 1], 0x4E76: ['TRAPV', 0, 0], 0x4E77: ['RTR', 0, 1] }[op];
  if (plain) {
    const [name, inner, words] = plain, sr = op === 0x4E72 ? c.word() : 0, priv = [0x4E70, 0x4E72, 0x4E73].includes(op);
    c.think(inner); c.fetch(words);
    if (name === 'RTS') c.bus(L);
    if (name === 'RTE' || name === 'RTR') { c.bus(L); c.bus(W); }
    if (name === 'ILLEGAL') { c.bus(L, 2); c.bus(W); }
    return { name, form: name === 'STOP' ? `#${h4(sr)}` : '', gen: name === 'STOP' ? '#n' : '', does: name === 'STOP' ? `the status register = ${h4(sr)}, then waits for an interrupt` : SET[name], flags: /STOP|RTE|RTR/.test(name) ? ALL : '', super: priv };
  }
  if ((op & 0xFFF0) === 0x4E40) { c.fetch(); c.think(6); c.bus(L, 2); c.bus(W); return { name: 'TRAP', form: `#${op & 15}`, gen: '#n', does: `calls the system: exception ${32 + (op & 15)}, its address is at ${h4(0x80 + 4 * (op & 15))}`, call: `TRAP #${op & 15}` }; }
  if ((op & 0xFFF8) === 0x4E50) { const d = s16(c.word()); c.fetch(); c.bus(L); return { name: 'LINK', form: `A${reg},#${signed(d)}`, gen: 'An,#n', does: `puts ${an(reg)} on the stack, ${an(reg)} = SP${d ? `, then SP${plus(d)}: room for local variables` : ''}` }; }
  if ((op & 0xFFF8) === 0x4E58) { c.bus(L); return { name: 'UNLK', form: `A${reg}`, gen: 'An', does: `SP = ${an(reg)}, then takes ${an(reg)} from the stack: the end of LINK` }; }
  if ((op & 0xFFF0) === 0x4E60) return { name: 'MOVE', s: L, form: op & 8 ? `USP,A${reg}` : `A${reg},USP`, gen: op & 8 ? 'USP,An' : 'An,USP', does: op & 8 ? `${an(reg)} = the stack pointer of user mode` : `the stack pointer of user mode = ${an(reg)}`, super: true };
  if ((op & 0xFF80) === 0x4E80) {                                                         // JSR, JMP
    const o = c.ea(mode, reg, L), jmp = op & 0x40;
    if (!control(o)) return null;
    const far = o.m === 'al', index = o.m === 'd8x' || o.m === 'pc8x';
    c.fetch(far ? 2 : jmp && index ? 2 : 1); c.think(o.m === 'ai' || far ? 0 : index && !jmp ? 6 : 2);
    if (!jmp) c.bus(L);
    const to = control(o) && o.addr === null ? `the address ${o.place}` : o.place;
    return { name: jmp ? 'JMP' : 'JSR', form: o.form, gen: 'ea', does: jmp ? `jumps to ${to}` : `calls the subroutine at ${to}: the way back goes on the stack`, address: o.near ? null : o.addr, library: !jmp && o.m === 'd16' && o.reg === 6 && o.d < 0 };
  }
  if ((op & 0xFFF8) === 0x4840) return { name: 'SWAP', form: `D${reg}`, gen: 'Dn', does: `exchanges the two words of D${reg}`, flags: LOGIC };
  if ((op & 0xFFC0) === 0x4840 || (op & 0x1C0) === 0x1C0) {                               // PEA, LEA
    const pea = (op & 0x1C0) !== 0x1C0, o = c.ea(mode, reg, L);
    if (!control(o)) return null;
    c.fetch(o.ext); c.think(o.m === 'd8x' || o.m === 'pc8x' ? 4 : 0);
    if (pea) c.bus(L);
    return pea ? { name: 'PEA', form: o.form, gen: 'ea', does: `puts the address ${o.place} on the stack`, address: o.near ? null : o.addr } : { name: 'LEA', form: `${o.form},A${x}`, gen: 'ea,An', does: `${an(x)} = the address ${o.place}`, address: o.addr };
  }
  if ((op & 0xFFB8) === 0x4880) { const l = op & 0x40; return { name: 'EXT', s: l ? L : W, form: `D${reg}`, gen: 'Dn', does: l ? `D${reg} = D${reg}.W with its sign, 32 bits` : `D${reg}.W = D${reg}.B with its sign`, flags: LOGIC }; }
  if ((op & 0xFB80) === 0x4880) {                                                         // MOVEM
    const mask = c.word(), load = op & 0x400, z = op & 0x40 ? L : W, o = c.ea(mode, reg, z);
    if (!o || !(load ? control(o) || o.m === 'pi' : (control(o) && memory(o)) || o.m === 'pd')) return null;
    const list = registers(mask, o.m === 'pd'), n = mask.toString(2).replace(/0/g, '').length, stack = reg === 7 && (o.m === 'pi' || o.m === 'pd');
    c.fetch(1 + o.ext); c.bus(z, n); c.think(o.m === 'd8x' || o.m === 'pc8x' ? 2 : 0);
    if (load) c.bus(W);
    return { name: 'MOVEM', s: z, form: load ? `${o.form},${list}` : `${list},${o.form}`, gen: load ? 'ea,list' : 'list,ea', writes: !load, address: o.addr,
      does: stack ? `${load ? 'takes' : 'puts'} ${list} ${load ? 'from' : 'on'} the stack` : `${load ? 'loads' : 'stores'} ${list} ${load ? 'from' : 'at'} ${o.place}${o.m === 'pd' ? ', downwards' : ''}${o.m === 'pi' ? `; then ${an(reg)} + ${n * STEP[z]}` : ''}`, note: load && z === W ? 'every register gets the sign to 32 bits' : '' };
  }
  if ((op & 0x1C0) === 0x180) {                                                           // CHK
    const o = c.ea(mode, reg, W);
    if (!data(o)) return null;
    c.read(o); c.think(6);
    return { name: 'CHK', form: `${o.form},D${x}`, gen: `${G(o)},Dn`, does: `exception when D${x}.W is less than 0 or greater than ${o.value}${side(o)}`, flags: 'N', ...what(o) };
  }
  if (op & 0x100) return null;
  if (s === 3 && x < 4) {                                                                 // the status register
    const o = c.ea(mode, reg, W), from = x === 0;
    if (x === 1 || !(from ? alter(o) : data(o))) return null;
    if (from) { change(o); if (!o.mem) c.think(2); } else { c.read(o); c.fetch(); c.think(4); }
    const to = x === 3 ? 'SR' : 'CCR';
    return from ? { name: 'MOVE', s: W, form: `SR,${o.form}`, gen: `SR,${G(o)}`, does: `copies the status register to ${o.value}${side(o)}`, writes: o.mem, ...what(o) }
      : { name: 'MOVE', s: W, form: `${o.form},${to}`, gen: `${G(o)},${to}`, does: `${x === 3 ? 'the status register' : 'the flags'} = ${o.value}${side(o)}`, flags: ALL, super: x === 3, ...what(o) };
  }
  if ((op & 0xFFC0) === 0x4800 || (op & 0xFFC0) === 0x4AC0) {                             // NBCD, TAS
    const o = c.ea(mode, reg, B), tas = op & 0x200;
    if (!alter(o)) return null;
    change(o);
    if (tas ? o.mem : !o.mem) c.think(2);
    return { name: tas ? 'TAS' : 'NBCD', form: o.form, gen: G(o), does: `${tas ? `tests ${o.value}, then sets its bit 7` : `${o.value} = 0 - its two decimal digits - X`}${side(o)}`, flags: tas ? LOGIC : 'X Z C', writes: o.mem, ...what(o) };
  }
  const name = { 0: 'NEGX', 1: 'CLR', 2: 'NEG', 3: 'NOT', 5: 'TST' }[x], o = name && s < 3 ? c.ea(mode, reg, s) : null;
  if (!alter(o)) return null;
  if (name === 'TST') c.read(o); else { change(o); if (!o.mem && s === L) c.think(2); }
  return { name, s, form: o.form, gen: G(o), writes: o.mem && name !== 'TST', ...what(o), flags: { NEGX: SUM, CLR: 'Z = 1, N = 0, V = 0, C = 0', NEG: SUM, NOT: LOGIC, TST: LOGIC }[name],
    does: { NEGX: `${o.value} = 0 - itself - X`, CLR: `sets ${o.value} to 0`, NEG: `${o.value} = 0 - itself: the other sign`, NOT: `turns over all bits of ${o.value}`, TST: `compares ${o.value} with 0` }[name] + side(o),
    note: name === 'CLR' && o.mem ? 'reads the place before it writes' : '' };
}

const knows = (cpu) => cpu === '68000' || cpu === '68008';

/** "12 clocks", "10 clocks when it jumps, else 8", "6 clocks + 2 for each place". */
function timeText(r) {
  if (!r.t.length) return '';
  if (r.t.length > 1) return r.t.map((t, i) => `${t}${i ? '' : ' clocks'} ${r.when[i]}`).join(', ').replace(/(\d+) else$/, 'else $1');
  return `${r.most ? 'up to ' : ''}${r.t[0]} clocks${r.per ? ` + ${r.per} for each place` : ''}`;
}

/** An instruction from its bytes, for the line under the listing: as cpu6502.describe, with at = its address, call = "TRAP #1" for the machine's help. */
function describe(cpu, bytes, machine, at = null) {
  const r = knows(cpu) && bytes ? decode(bytes, at, cpu) : null;
  if (!r) return null;
  const notes = [r.note, r.super ? 'only in supervisor mode' : '', machine === 'amiga' && r.library ? "a library's function: A6 is the library's base" : ''];
  return { name: r.name && r.s !== null ? `${r.name}.${SZ[r.s]}` : r.name, form: r.form, does: r.does, flags: r.flags, cycles: timeText(r), note: notes.filter(Boolean).join('; '),
    address: r.address === null ? null : r.address % (cpu === '68008' ? 0x100000 : 0x1000000), writes: r.writes, port: null, restart: r.call };
}

/** Whether a listing's line is this instruction: assemblers and disassemblers have several names for some. */
function same(name, text) {
  if (!name) return true;
  const plain = (n) => n.toUpperCase().replace(/\..*/, '').replace(/^DBF$/, 'DBRA').replace(/^(B|S|DB)HS$/, '$1CC').replace(/^(B|S|DB)LO$/, '$1CS').replace(/^(MOVE|ADD|SUB|CMP|AND|OR|EOR)[AIQM]$/, '$1');
  if (/^LINE|^ILLEGAL/.test(name)) return true;
  return String(text).trim().split(/[\s,]+/).slice(0, 8).some((w) => plain(w) === plain(name));
}

/** The instruction set for a list, as cpu6502.list: a line for each kind of operands with its sizes; times from the shortest to the longest. */
let lists = {};
function list(cpu) {
  if (lists[cpu]) return lists[cpu];
  const by = new Map();
  for (let op = 0; op < 0xA000 || (op >= 0xB000 && op < 0xF000); op = op === 0x9FFF ? 0xB000 : op + 1) {
    const r = decode([op >> 8, op & 255, 0, 1, 0, 0, 0, 0, 0, 0], null, cpu);
    if (!r.name) continue;
    const cc = /^DB/.test(r.name) ? 'DBcc' : line5(op) ? 'Scc' : /^B(?!RA|SR|TST|CHG|CLR|SET)/.test(r.name) ? r.name : null, name = cc || r.name;
    if (!by.has(name)) by.set(name, { name, does: SET[name] || `jumps when ${WHEN[op >> 8 & 15]}`, flags: '', isNew: false, forms: new Map() });
    const e = by.get(name), key = r.gen;
    if (r.flags.length > e.flags.length) e.flags = r.flags;
    if (!e.forms.has(key)) e.forms.set(key, { form: r.gen, sizes: new Set(), low: Infinity, high: 0, more: false, op, n: 0, note: '' });
    const f = e.forms.get(key);
    if (r.s !== null) f.sizes.add(r.s);
    f.low = Math.min(f.low, ...r.t); f.high = Math.max(f.high, ...r.t); f.n++;
    if (r.per || name === 'MOVEM') f.more = true;
    if (r.super) f.note = 'only in supervisor mode';
  }
  const out = [...by.values()].map((e) => ({ ...e, forms: [...e.forms.values()].map((f) => ({ form: `${f.sizes.size ? `.${[...f.sizes].sort().map((z) => SZ[z]).join('')} ` : ''}${f.form}`.trim(),
    cycles: `${f.low === f.high ? f.low : `${f.low}-${f.high}`}${f.more ? '+' : ''}`, note: f.note, op: `${h4(f.op)}${f.n > 1 ? '..' : ''}`, all: `${f.n} opcodes, the first is ${h4(f.op)}`, n: f.n })) })).sort((a, b) => (a.name.toUpperCase() < b.name.toUpperCase() ? -1 : 1));
  return (lists[cpu] = out);
}
const line5 = (op) => op >> 12 === 5 && (op >> 6 & 3) === 3;

const page = (machine) => ({ find: 'MOVEM, stack, sign, BHI, $4E75',
  legend: `Time in clocks, ${{ ql: '7.5 million a second; the 68008 fetches every word in two steps of 4 clocks', amiga: '7.09 million a second (PAL)' }[machine] || '8 million a second'}: from the shortest to the longest, by the operands; + more for each register or place. .BWL: byte, word, long word. ea: (An), (An)+, -(An), d(An), d(An,Rn), an address, for reading also d(PC), d(PC,Rn). #q: 1 to 8. After CMP x,y a condition speaks about y. SP is A7. X, the fifth flag: the carry for ADDX, ROXL.` });

module.exports = { knows, decode, describe, same, list, page, timeText, SET, WHEN };
