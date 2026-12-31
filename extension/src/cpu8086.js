// The 8086 and 80286 for the inspector's help (IBM PC): the instructions as a list. The PC kit lists the code since v1.12, but nothing is
// explained in a listing. Sources: IBM PC AT Technical Reference 6280070, section 6 (instructions and opcodes, PDF p. 371-389); the times
// are those of the kit's emulator, 86Box, for its 286. Compared: names and opcodes with GNU objdump, what an 8088 has with the kit's
// assembler, the times with 86Box's source, the flags with a running processor. No VS Code in here.
'use strict';

const NEW = 'not on an 8088 or 8086', PM = 'for protected mode, not on an 8088 or 8086';
const SUM = 'O S Z A C P', LOGIC = 'S Z P, O = 0, C = 0', TURN = 'O C';
const MEM = '2/7';

/** The eight with the same forms, from the opcode of the first on. */
const alu = (base, n, cmp) => [[`${hx(base)},${hx(base + 1)}`, 'r/m,r', cmp ? '2/5' : MEM], [`${hx(base + 2)},${hx(base + 3)}`, 'r,r/m', MEM], [`${hx(base + 4)},${hx(base + 5)}`, 'A,n', '2'],
  [`80/${n},81/${n},83/${n}`, 'r/m,n', MEM]];
const turn = (n, slow) => [[`D0/${n},D1/${n}`, 'r/m,1', slow ? '10/11' : '3/7'], [`D2/${n},D3/${n}`, 'r/m,CL', slow ? '9/10+n' : '3/7'], [`C0/${n},C1/${n}`, 'r/m,n', slow ? '9/10+n' : '3/7', NEW]];
const jump = (op) => [[op, 'near', '7/3']];
const one = (op, t, note) => [[op, '', t, note]];
function hx(n) { return n.toString(16).toUpperCase().padStart(2, '0'); }
/** "40-47" -> 40,41,...47 */
const spread = (s) => s.split(',').flatMap((x) => { const m = /^(..)-(..)$/.exec(x); return m ? Array.from({ length: parseInt(m[2], 16) - parseInt(m[1], 16) + 1 }, (_, i) => hx(parseInt(m[1], 16) + i)) : [x]; });

// name: [what it does, flags, forms: [opcodes ("80/7": 7 in the middle three bits of the next byte), operands, time, note]]
const SET = {
  AAA: ['after ADD of two unpacked BCD digits: corrects AL, the carry goes to AH', 'A C', one('37', '4')],
  AAD: ['before DIV: AL = AH x 10 + AL, AH = 0', 'S Z P', one('D5 0A', '19')],
  AAM: ['after MUL of two digits: AH = AL / 10, AL = the rest', 'S Z P', one('D4 0A', '17')],
  AAS: ['after SUB of two unpacked BCD digits: corrects AL, the borrow goes to AH', 'A C', one('3F', '4')],
  ADC: ['adds the second and the carry to the first', SUM, alu(0x10, 2)],
  ADD: ['adds the second to the first', SUM, alu(0x00, 0)],
  AND: ['keeps only the bits that are 1 in both', LOGIC, alu(0x20, 4)],
  ARPL: ['raises the privilege level of a selector to that of the caller', 'Z', [['63', 'r/m,r', '20', PM]]],
  BOUND: ['calls INT 5 when r is not between the two words at m', '', [['62', 'r,m', '10', NEW]]],
  CALL: ['calls a subroutine: the way back goes on the stack; far: CS first, then IP', '', [['E8', 'near', '7'], ['FF/2', 'r/m', '7/10'], ['9A', 'far', '13'], ['FF/3', 'far m', '13']]],
  CBW: ['AL to AX, with its sign', '', one('98', '3')],
  CLC: ['carry = 0', 'C = 0', one('F8', '2')],
  CLD: ['the string instructions count up', 'D = 0', one('FC', '2')],
  CLI: ['holds interrupts off', 'I = 0', one('FA', '3')],
  CLTS: ['clears the flag that a task was switched', '', one('0F 06', '5', PM)],
  CMC: ['turns the carry over', 'C', one('F5', '2')],
  CMP: ['compares: the flags as after first - second, nothing is stored', SUM, alu(0x38, 7, true)],
  CMPSB: ['compares the byte at DS:SI with the one at ES:DI, both go on by 1; CMPSW: words, by 2', SUM, one('A6,A7', '10')],
  CWD: ['AX to DX:AX, with its sign: before IDIV', '', one('99', '2')],
  DAA: ['after ADD of packed BCD numbers: corrects AL', 'S Z A C P', one('27', '4')],
  DAS: ['after SUB of packed BCD numbers: corrects AL', 'S Z A C P', one('2F', '4')],
  DEC: ['takes 1 away, the carry stays', 'O S Z A P', [['48-4F', 'r16', '2'], ['FE/1,FF/1', 'r/m', MEM]]],
  DIV: ['without sign. r/m8: AL = AX / it, AH = the rest; r/m16: AX = DX:AX / it, DX = the rest. Too large or by 0: INT 0', 'undefined', [['F6/6', 'r/m8', '14'], ['F7/6', 'r/m16', '22']]],
  ENTER: ["makes a routine's frame: PUSH BP, MOV BP,SP, SUB SP,n; the second number: how deep it is nested", '', [['C8', 'n,n', '10', NEW]]],
  ESC: ['an instruction for the coprocessor (80287)', '', [['D8-DF', 'n,r/m', '']]],
  HLT: ['waits for the next interrupt', '', one('F4', '')],
  IDIV: ['as DIV, with sign', 'undefined', [['F6/7', 'r/m8', '19'], ['F7/7', 'r/m16', '27']]],
  IMUL: ['with sign. r/m8: AX = AL x it; r/m16: DX:AX = AX x it; with a number: r = r/m x n', 'O C: the high half is needed', [['F6/5', 'r/m8', '14'], ['F7/5', 'r/m16', '22'], ['69,6B', 'r,r/m,n', '14/17', NEW]]],
  IN: ['reads a port into AL or AX', '', [['E4,E5', 'A,n', '12'], ['EC,ED', 'A,DX', '12']]],
  INC: ['adds 1, the carry stays', 'O S Z A P', [['40-47', 'r16', '2'], ['FE/0,FF/0', 'r/m', MEM]]],
  INSB: ['reads port DX to the byte at ES:DI, DI goes on; INSW: a word', '', one('6C,6D', '15', NEW)],
  INT: ['calls the interrupt n: its address is at 0:n x 4. Puts the flags, CS and IP on the stack', 'I = 0, T = 0', [['CD', 'n', '23'], ['CC', '3', '23']]],
  INTO: ['calls INT 4 when O is 1', 'I = 0, T = 0', one('CE', '23/3')],
  IRET: ['back from an interrupt: takes IP, CS and the flags from the stack', 'all', one('CF', '17')],
  JA: ['jumps when above, without sign: C and Z are 0 (also JNBE)', '', jump('77')],
  JAE: ['jumps when above or equal, without sign: C is 0 (also JNB, JNC)', '', jump('73')],
  JB: ['jumps when below, without sign: C is 1 (also JC, JNAE)', '', jump('72')],
  JBE: ['jumps when below or equal, without sign: C or Z is 1 (also JNA)', '', jump('76')],
  JCXZ: ['jumps when CX is 0', '', [['E3', 'near', '9/5']]],
  JE: ['jumps when equal, or zero: Z is 1 (also JZ)', '', jump('74')],
  JG: ['jumps when greater, with sign: Z is 0 and S = O (also JNLE)', '', jump('7F')],
  JGE: ['jumps when greater or equal, with sign: S = O (also JNL)', '', jump('7D')],
  JL: ['jumps when less, with sign: S is not O (also JNGE)', '', jump('7C')],
  JLE: ['jumps when less or equal, with sign: Z is 1 or S is not O (also JNG)', '', jump('7E')],
  JMP: ['jumps; far: also to another segment', '', [['EB', 'near', '7'], ['E9', 'in CS', '7'], ['FF/4', 'r/m', '7/10'], ['EA', 'far', '11'], ['FF/5', 'far m', '11']]],
  JNE: ['jumps when not equal, or not zero: Z is 0 (also JNZ)', '', jump('75')],
  JNO: ['jumps without an overflow: O is 0', '', jump('71')],
  JNS: ['jumps when not negative: S is 0', '', jump('79')],
  JO: ['jumps after an overflow: O is 1', '', jump('70')],
  JP: ['jumps with even parity of the low byte: P is 1 (also JPE)', '', jump('7A')],
  JPO: ['jumps with odd parity of the low byte: P is 0 (also JNP)', '', jump('7B')],
  JS: ['jumps when negative: S is 1', '', jump('78')],
  LAHF: ['AH = the flags S Z A P C', '', one('9F', '3')],
  LAR: ['reads the access rights of a segment', 'Z', [['0F 02', 'r,r/m', '11', PM]]],
  LDS: ['loads r and DS from the four bytes at m: a far pointer', '', [['C5', 'r,m', '7']]],
  LEA: ['r = the offset of m, nothing is read', '', [['8D', 'r,m', '2']]],
  LEAVE: ['ends the frame of ENTER: MOV SP,BP, POP BP', '', one('C9', '4', NEW)],
  LES: ['loads r and ES from the four bytes at m: a far pointer', '', [['C4', 'r,m', '7']]],
  LGDT: ['sets the place of the global descriptor table', '', [['0F 01/2', 'm', '11', PM]]],
  LIDT: ['sets the place of the interrupt table', '', [['0F 01/3', 'm', '11', 'not on an 8088 or 8086; works in real mode too']]],
  LLDT: ['sets the local descriptor table', '', [['0F 00/2', 'r/m', '20', PM]]],
  LMSW: ['sets the machine status word; bit 0 switches to protected mode', '', [['0F 01/6', 'r/m', '12', PM]]],
  LOCK: ['a prefix: no other chip gets the bus during the instruction', '', one('F0', '4')],
  LODSB: ['AL = the byte at DS:SI, SI goes on by 1; LODSW: AX, by 2', '', one('AC,AD', '5')],
  LOOP: ['CX = CX - 1, jumps when CX is not 0', '', [['E2', 'near', '11']]],
  LOOPE: ['as LOOP, but only when Z is 1 too (also LOOPZ)', '', [['E1', 'near', '11']]],
  LOOPNE: ['as LOOP, but only when Z is 0 too (also LOOPNZ)', '', [['E0', 'near', '11']]],
  LSL: ['reads the size of a segment', 'Z', [['0F 03', 'r,r/m', '10', PM]]],
  LTR: ['sets the task register', '', [['0F 00/3', 'r/m', '20', PM]]],
  MOV: ['copies the second to the first', '', [['88,89', 'r/m,r', '2'], ['8A,8B', 'r,r/m', '2/4'], ['B0-BF', 'r,n', '2'], ['C6/0,C7/0', 'm,n', '2'], ['A0,A1', 'A,m', '4'], ['A2,A3', 'm,A', '2'], ['8E', 's,r/m', '2/5'], ['8C', 'r/m,s', '2/3']]],
  MOVSB: ['copies the byte at DS:SI to ES:DI, both go on by 1; MOVSW: a word, by 2', '', one('A4,A5', '7')],
  MUL: ['without sign. r/m8: AX = AL x it; r/m16: DX:AX = AX x it', 'O C: the high half is not 0', [['F6/4', 'r/m8', '13'], ['F7/4', 'r/m16', '21']]],
  NEG: ['0 - value: the other sign', SUM, [['F6/3,F7/3', 'r/m', MEM]]],
  NOP: ['does nothing', '', one('90', '3')],
  NOT: ['turns over all bits', '', [['F6/2,F7/2', 'r/m', MEM]]],
  OR: ['sets the bits that are 1 in one of the two; OR AX,AX: is it 0?', LOGIC, alu(0x08, 1)],
  OUT: ['writes AL or AX to a port', '', [['E6,E7', 'n,A', '10'], ['EE,EF', 'DX,A', '11']]],
  OUTSB: ['writes the byte at DS:SI to port DX, SI goes on; OUTSW: a word', '', one('6E,6F', '14', NEW)],
  POP: ['takes a word from the stack. POP SS: no interrupt before the next instruction', '', [['58-5F', 'r16', '4'], ['8F/0', 'm', '5'], ['07,17,1F', 's', '7']]],
  POPA: ['takes DI SI BP BX DX CX AX from the stack, not SP', '', one('61', '24', NEW)],
  POPF: ['takes the flags from the stack', 'all', one('9D', '5')],
  PUSH: ['puts a word on the stack', '', [['50-57', 'r16', '2'], ['FF/6', 'm', '5'], ['06,0E,16,1E', 's', '2'], ['68,6A', 'n', '2', NEW]]],
  PUSHA: ['puts AX CX DX BX SP BP SI DI on the stack', '', one('60', '18', NEW)],
  PUSHF: ['puts the flags on the stack', '', one('9C', '4')],
  RCL: ['turns the bits left through the carry', TURN, turn(2, true)],
  RCR: ['turns the bits right through the carry', TURN, turn(3, true)],
  REP: ['a prefix: a string instruction again until CX is 0. MOVS 4 each, STOS 5, INS 15, OUTS 14', '', one('F3', '2')],
  REPE: ['a prefix for CMPS and SCAS: again while equal, until CX is 0 (also REPZ). CMPS 9 each, SCAS 8', '', one('F3', '2')],
  REPNE: ['a prefix for CMPS and SCAS: again until equal, or CX is 0 (also REPNZ). CMPS 9 each, SCAS 8', '', one('F2', '2')],
  RET: ['back from a subroutine; n: takes n bytes more off the stack', '', [['C3', '', '10'], ['C2', 'n', '10'], ['CB', 'far', '15'], ['CA', 'far n', '15']]],
  ROL: ['turns the bits left, the top one also goes to the carry', TURN, turn(0)],
  ROR: ['turns the bits right, bit 0 also goes to the carry', TURN, turn(1)],
  SAHF: ['the flags S Z A P C = AH', 'S Z A P C', one('9E', '3')],
  SAR: ['shifts right and keeps the sign, bit 0 goes to the carry', 'O S Z P C', turn(7)],
  SBB: ['takes the second and the carry from the first', SUM, alu(0x18, 3)],
  SCASB: ['compares AL with the byte at ES:DI, DI goes on by 1; SCASW: AX, by 2', SUM, one('AE,AF', '7')],
  'seg:': ['a prefix: the next operand is in ES, CS, SS or DS (in this order)', '', one('26,2E,36,3E', '4')],
  SGDT: ['stores the place of the global descriptor table', '', [['0F 01/0', 'm', '7', PM]]],
  SHL: ['shifts left: twice the value, the top bit goes to the carry (also SAL)', 'O S Z P C', turn(4)],
  SHR: ['shifts right: half the value without sign, bit 0 goes to the carry', 'O S Z P C', turn(5)],
  SIDT: ['stores the place of the interrupt table', '', [['0F 01/1', 'm', '7', NEW]]],
  SLDT: ['stores the local descriptor table', '', [['0F 00/0', 'r/m', '4', PM]]],
  SMSW: ['stores the machine status word: bit 0 = protected mode', '', [['0F 01/4', 'r/m', '2', NEW]]],
  STC: ['carry = 1', 'C = 1', one('F9', '2')],
  STD: ['the string instructions count down', 'D = 1', one('FD', '2')],
  STI: ['allows interrupts, after the next instruction', 'I = 1', one('FB', '2')],
  STOSB: ['stores AL at ES:DI, DI goes on by 1; STOSW: AX, by 2', '', one('AA,AB', '4')],
  STR: ['stores the task register', '', [['0F 00/1', 'r/m', '4', PM]]],
  SUB: ['takes the second from the first', SUM, alu(0x28, 5)],
  TEST: ['tests bits: the flags as after AND, nothing is stored', LOGIC, [['84,85', 'r/m,r', '2/5'], ['A8,A9', 'A,n', '2'], ['F6/0,F7/0', 'r/m,n', '2/5']]],
  VERR: ['can the segment be read? Z is 1: yes', 'Z', [['0F 00/4', 'r/m', '20', PM]]],
  VERW: ['can the segment be written? Z is 1: yes', 'Z', [['0F 00/5', 'r/m', '20', PM]]],
  WAIT: ['waits for the coprocessor', '', one('9B', '4')],
  XCHG: ['exchanges the two; with memory no other chip gets the bus', '', [['86,87', 'r/m,r', '3/5'], ['91-97', 'AX,r16', '3']]],
  XLAT: ['AL = the byte at DS:BX+AL: a table', '', one('D7', '5')],
  XOR: ['turns over the bits that are 1 in the second; XOR AX,AX is AX = 0', LOGIC, alu(0x30, 6)],
};

const knows = (cpu) => /^80\d*86/.test(String(cpu));

/** Nothing is explained in a listing: the kit has none. */
const describe = () => null;

/** The instruction set for a list, as cpu6502.list. An opcode with /n: n is in bits 3-5 of the byte behind it. */
function list(cpu) {
  if (!knows(cpu)) return [];
  return Object.entries(SET).map(([name, [does, flags, forms]]) => ({ name, does, flags, isNew: false,
    forms: forms.map(([ops, form, cycles, note]) => { const all = spread(ops); return { form, cycles, note: note || '', op: `$${all[0]}${all.length > 1 ? '..' : ''}`, all: all.map((o) => `$${o}`).join(', ') }; }) }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** How many bytes the instruction at the start of bytes has (8086, and what the 286 has more), with its prefixes; 0: none, or cut off. */
function length(bytes) {
  let i = 0;
  while (i < bytes.length && [0x26, 0x2E, 0x36, 0x3E, 0xF0, 0xF2, 0xF3].includes(bytes[i])) i++;
  const op = bytes[i++], next = bytes[i], reg = next >> 3 & 7;
  if (op === undefined || i > 5) return 0;
  const place = () => (next === undefined ? NaN : next >= 0xC0 ? 1 : (next & 0xC7) === 6 ? 3 : 1 + (next >> 6));     // the byte behind the opcode and its displacement
  let n;
  if (op === 0x0F) { if (![0, 1, 2, 3, 5, 6].includes(next)) return 0; i++; if (next > 3) n = 0; else { const m = bytes[i]; n = m === undefined ? NaN : m >= 0xC0 ? 1 : (m & 0xC7) === 6 ? 3 : 1 + (m >> 6); } }
  else if (op < 0x40) { const k = op & 7; n = k < 4 ? place() : k === 4 ? 1 : k === 5 ? 2 : 0; }
  else if (op < 0x60) n = 0;
  else if (op < 0x70) { if (op === 0x60 || op === 0x61 || op >= 0x6C) n = 0; else if (op === 0x62) { if (next >= 0xC0) return 0; n = place(); } else if (op === 0x63) n = place(); else if (op < 0x68) return 0; else n = [2, place() + 2, 1, place() + 1][op & 3]; }
  else if (op < 0x80) n = 1;
  else if (op < 0x90) {
    if ((op === 0x8C || op === 0x8E) && reg > 3 || op === 0x8E && reg === 1 || op === 0x8D && next >= 0xC0 || op === 0x8F && reg) return 0;
    n = place() + (op === 0x81 ? 2 : op < 0x84 && op !== 0x81 ? 1 : 0);
  } else if (op < 0xA0) n = op === 0x9A ? 4 : 0;
  else if (op < 0xB0) n = op < 0xA4 ? 2 : op === 0xA8 ? 1 : op === 0xA9 ? 2 : 0;
  else if (op < 0xC0) n = op < 0xB8 ? 1 : 2;
  else if (op < 0xD0) {
    if ((op === 0xC4 || op === 0xC5) && next >= 0xC0 || (op === 0xC6 || op === 0xC7) && reg) return 0;
    n = op < 0xC2 ? place() + 1 : op === 0xC2 || op === 0xCA ? 2 : op === 0xC4 || op === 0xC5 ? place() : op === 0xC6 ? place() + 1 : op === 0xC7 ? place() + 2 : op === 0xC8 ? 3 : op === 0xCD ? 1 : 0;
    if (op < 0xC2 && reg === 6) return 0;
  } else if (op < 0xD8) { if (op === 0xD6 || op < 0xD4 && reg === 6) return 0; n = op < 0xD4 ? place() : op === 0xD7 ? 0 : 1; }
  else if (op < 0xE0) n = place();
  else if (op < 0xE8) n = 1;
  else if (op < 0xF0) n = op < 0xEA ? 2 : op === 0xEA ? 4 : op === 0xEB ? 1 : 0;
  else if (op === 0xF1) return 0;
  else if (op < 0xF6 || (op > 0xF7 && op < 0xFE)) n = 0;
  else if (op < 0xF8) { if (reg === 1) return 0; n = place() + (reg ? 0 : op === 0xF6 ? 1 : 2); }
  else { if (op === 0xFE ? reg > 1 : reg === 7 || ((reg === 3 || reg === 5) && next >= 0xC0)) return 0; n = place(); }
  return i + n <= bytes.length ? i + n : 0;                       // also for NaN
}

const page = () => ({ find: 'MOVSB, carry, sign, JB, $CD', title: '8086 and 80286',
  legend: 'Time in clocks of the 286, 8 million a second in the kit, as 86Box counts them; what the memory adds is not in it. 2/7: with a register / with memory; a jump: 7/3 when it jumps / when not; +n: for each place (a real 286 also takes longer for SHL and the like by many places). ' +
    'r: a register, r/m: a register or memory, A: AL or AX, s: a segment register, n: a number, near: up to 128 bytes away (CALL: in CS), $80/7: 7 in bits 3-5 of the next byte. After CMP x,y a condition speaks about x. *: not on an 8088 or 8086, and the kit\'s programs do without (wcc -0).' });

module.exports = { knows, describe, list, page, length, SET, spread };
