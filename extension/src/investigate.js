// The Investigator of the inspector: finds where a program keeps a value without its source (lives, energy, a
// score), changes memory and takes the changes back, and disarms an instruction. What the Turbo Freezer did on a
// real Atari XL, for any program in the emulator. Works on bytes a kit's server gave. No VS Code in here.
'use strict';
const z80 = require('./cpuz80'), mos = require('./cpu6502'), m68k = require('./cpu68000'), x86 = require('./cpu8086'), ti = require('./cpu9900');

// where programs keep their values, per machine; hardware registers are no memory: what is read there is not what was
// written. bank: the kit's name for the RAM where a ROM can lie over it: searches and changes go to the RAM, and an
// instruction in the ROM cannot be disarmed. rom: always there, no RAM under it. hidden: the kit cannot look under a ROM,
// only say that one lies there now. newer: only with a kit whose read_memory knows the bank. under: what a change is called
// when the processor sees something else there now, below / from the address. big: the high byte comes first, words are at even
// addresses. top: where the addresses end (64 KB without it). needs: a tool only the kits have that can do all of this.
const MACHINES = {
  'atari-xl': { ram: [[0x0000, 0xBFFF]], hardware: [[0xD000, 0xD7FF]], cpu: '6502', block: 4096 },
  c64: { ram: [[0x0002, 0xCFFF], [0xE000, 0xFFFF]], hardware: [[0x0000, 0x0001], [0xD000, 0xDFFF]], cpu: '6502', block: 4096, bank: 'ram' },
  apple2: { ram: [[0x0000, 0xBFFF], [0xD000, 0xFFFF]], hardware: [[0xC000, 0xCFFF]], cpu: '65C02', block: 4096, bank: 'ram', newer: true,
    under: [0xC000, 'in the main memory; the processor sees the auxiliary memory there now'] },
  'zx-spectrum': { ram: [[0x4000, 0xFFFF]], hardware: [], rom: [[0x0000, 0x3FFF]], cpu: 'Z80', block: 4096 },
  cpc: { ram: [[0x0000, 0x3FFF], [0x4000, 0xBFFF], [0xC000, 0xFFFF]], hardware: [], cpu: 'Z80', block: 16384, bank: 'ram', hidden: true,
    noFreeze: 'CPCSyntaxError can load a snapshot over its interface, but not save one' },
  // the kits' machines as they start them: an ST with 1 MB, an Amiga 500 with 512 KB more, a QL with 896 KB, an AT with 640 KB
  'atari-st': { ram: [[0x000008, 0x0FFFFF]], hardware: [[0xFF8000, 0xFFFFFF]], rom: [[0xE00000, 0xEFFFFF], [0xFA0000, 0xFEFFFF]], cpu: '68000', block: 65536, big: true, top: 0x1000000, needs: 'freeze' },
  amiga: { ram: [[0x000000, 0x07FFFF], [0xC00000, 0xC7FFFF]], hardware: [[0xA00000, 0xBFFFFF], [0xC80000, 0xDFFFFF]], rom: [[0xE00000, 0xFFFFFF]], cpu: '68000', block: 65536, big: true, top: 0x1000000, needs: 'freeze' },
  ql: { ram: [[0x20000, 0xFFFFF]], hardware: [[0x18000, 0x1BFFF]], rom: [[0x00000, 0x17FFF], [0x1C000, 0x1FFFF]], cpu: '68008', block: 65536, big: true, top: 0x100000, needs: 'freeze' },
  pc: { ram: [[0x00000, 0x9FFFF]], hardware: [], rom: [[0xC0000, 0xFFFFF]], cpu: '8086', block: 65536, pair: true, top: 0x100000, needs: 'disassemble',
    noFreeze: '86Box cannot save its state' },
  // with the 32K card; $8000-$82FF is the small RAM again and stays out, or every find there would come four times
  'ti99-4a': { ram: [[0x2000, 0x3FFF], [0x8300, 0x83FF], [0xA000, 0xFFFF]], hardware: [[0x8400, 0x9FFF]], rom: [[0x0000, 0x1FFF], [0x4000, 0x7FFF]], cpu: 'TMS9900', block: 4096, big: true, top: 0x10000 },
};

/** How the value moved since the last search. */
const HOWS = {
  any: { label: 'unknown', test: () => true },
  is: { label: 'is', value: true, test: (now, was, v) => now === v },
  down: { label: 'went down', test: (now, was) => now < was },
  up: { label: 'went up', test: (now, was) => now > was },
  changed: { label: 'changed', test: (now, was) => now !== was },
  same: { label: 'stayed the same', test: (now, was) => now === was },
};

const at = (image, addr, size, big) => {
  const i = addr - image.from;
  if (size === 1) return image.bytes[i];
  return big ? image.bytes[i] * 256 + image.bytes[i + 1] : image.bytes[i + 1] * 256 + image.bytes[i];
};

/** What a read says when a ROM lies over the RAM and the kit cannot look under it. */
const isHidden = (e) => /^(error: )?a ROM lies over/i.test(e.message);

/** A picture of the memory: [{ from, to, bytes }]; read(addr, n) gives n bytes. bytes is null where a ROM hides the RAM now. */
async function snapshot(machine, read) {
  const { ram, block } = MACHINES[machine], out = [];
  for (const [from, to] of ram) {
    let bytes = new Uint8Array(to - from + 1);
    for (let a = from; a <= to; a += block) {
      const n = Math.min(block, to - a + 1);
      let got;
      try { got = await read(a, n); } catch (e) { if (!MACHINES[machine].hidden || !isHidden(e)) throw e; bytes = null; break; }
      if (!got || got.length !== n) throw new Error(`the memory at ${hex(a)} could not be read`);
      bytes.set(got, a - from);
    }
    out.push({ from, to, bytes });
  }
  return out;
}

/** The parts of a picture that a ROM hid, as text: "$0000-$3FFF", or ''. */
const hiddenIn = (images) => images.filter((x) => !x.bytes).map((x) => `${hex(x.from)}-${hex(x.to)}`).join(' and ');

/**
 * One round of a search. What a ROM hides now stays in the search as it was seen last. last: the round before ({ size, images, hits }) or null for a new one; how: a key of HOWS;
 * value: for "is"; big: the high byte comes first, and two bytes begin at an even address. Gives the new round; hits = addresses, sorted.
 */
function search(last, images, how, value, size, big = false) {
  const h = HOWS[how];
  if (!h) throw new Error(`no such search: ${how}`);
  size = last ? last.size : size === 2 ? 2 : 1;
  if (last) big = last.big;
  if (h.value && !(Number.isInteger(value) && value >= 0 && value < 256 ** size)) throw new Error(`the value has to be 0 to ${256 ** size - 1}`);
  if (!last && !h.value && how !== 'any') throw new Error('a new search begins with a value, or with "unknown"');
  const hits = [], keep = [];
  images.forEach((img, i) => {
    if (!img.bytes) {
      const was = last && last.images[i];
      keep.push(was && was.bytes ? was : img);
      if (was && was.bytes) for (const a of last.hits) if (a >= was.from && a <= was.to) hits.push(a);
      return;
    }
    keep.push(img);
    if (last && !last.images[i].bytes) return;                   // never seen before: nothing to compare with
    if (!last) {
      for (let a = img.from; a + size <= img.from + img.bytes.length; a += big ? size : 1) if (h.test(at(img, a, size, big), 0, value)) hits.push(a);
    } else {
      const was = last.images[i];
      for (const a of last.hits) if (a >= img.from && a + size <= img.from + img.bytes.length && h.test(at(img, a, size, big), at(was, a, size, big), value)) hits.push(a);
    }
  });
  return { size, big, images: keep, hits };
}

/** The value a round saw at an address. */
function valueAt(round, addr) {
  const img = round.images.find((x) => x.bytes && addr >= x.from && addr + round.size <= x.from + x.bytes.length);
  return img ? at(img, addr, round.size, round.big) : null;
}

/** What a change is called that went under what the processor sees there now. */
function underText(machine, addr) {
  const u = MACHINES[machine].under;
  return u && addr < u[0] ? u[1] : 'in the RAM under the ROM';
}

const hex = (n, w = 4) => `$${n.toString(16).toUpperCase().padStart(w, '0')}`;
const bytesText = (b) => Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');

/** "A9 00 EA", "$A9,$00" -> bytes; "=9" -> the value 9 in size bytes. Throws when it is neither. */
function parseBytes(text, size = 1, big = false) {
  const t = String(text).trim(), n = /^=\s*(\d+|\$[0-9a-f]+)$/i.exec(t);
  if (n) {
    let v = n[1][0] === '$' ? parseInt(n[1].slice(1), 16) : Number(n[1]);
    if (v >= 256 ** size) size = v < 65536 ? 2 : 0;
    if (!size) throw new Error(`${n[1]} does not fit into 2 bytes`);
    const out = [];
    for (let i = 0; i < size; i++) { out.push(v & 255); v = Math.floor(v / 256); }
    return big ? out.reverse() : out;
  }
  const list = t.split(/[\s,]+/).map((x) => x.replace(/^(\$|0x)/i, ''));
  const all = list.length === 1 && /^([0-9a-f]{2})+$/i.test(list[0]) ? list[0].match(/../g) : list;
  if (!t || all.length > 64 || !all.every((x) => /^[0-9a-f]{1,2}$/i.test(x))) throw new Error('bytes in hex, like A9 00 EA, or =9 for the value 9');
  return all.map((x) => parseInt(x, 16));
}

/** "$2000", "0x2000", "8192" -> 8192. */
function parseAddress(text) {
  const m = /^(?:(?:\$|0x)([0-9a-f]{1,8})|(\d+))$/i.exec(String(text).trim());
  if (!m) throw new Error(`no such address or name: ${text}`);
  return m[1] ? parseInt(m[1], 16) : Number(m[2]);
}

/** Whether memory can be changed there: null, or why not. */
function refuse(machine, addr, n) {
  const m = MACHINES[machine];
  if (addr < 0 || addr + n > (m.top || 0x10000)) return 'that is outside the memory';
  for (const [from, to] of m.rom || []) if (addr <= to && addr + n > from) return `${hex(from)} to ${hex(to)} are the ROM: nothing can be changed there`;
  for (const [from, to] of m.hardware) if (addr <= to && addr + n > from) return `${hex(from)} to ${hex(to)} are hardware registers: change the instruction that reads them instead`;
  if (m.top && !m.ram.some(([from, to]) => addr >= from && addr + n - 1 <= to)) return `there is no memory at ${hex(addr)}`;
  return null;
}

// 6502: instructions by length, for disarm. 0 = none of the official ones.
const LEN6502 = (op) => {
  const lo = op & 0x1F;
  if (op === 0x20) return 3;
  if (op === 0x00 || op === 0x40 || op === 0x60) return 1;
  if ((op & 3) === 3 || [0x02, 0x12, 0x22, 0x32, 0x42, 0x52, 0x62, 0x72, 0x92, 0xB2, 0xD2, 0xF2, 0x04, 0x0C, 0x14, 0x1A, 0x1C, 0x34, 0x3A, 0x3C, 0x44, 0x54, 0x5A, 0x5C, 0x64, 0x74, 0x7A, 0x7C, 0x80, 0x82, 0x89, 0x9C, 0x9E, 0xC2, 0xD4, 0xDA, 0xDC, 0xE2, 0xF4, 0xFA, 0xFC].includes(op)) return 0;
  if (lo === 0x08 || lo === 0x18 || lo === 0x0A || lo === 0x1A) return 1;
  if (lo === 0x19 || (lo >= 0x0C && lo <= 0x0E) || (lo >= 0x1C && lo <= 0x1E)) return 3;
  return 2;
};
const LOADS = { 0xA5: 0xA9, 0xB5: 0xA9, 0xAD: 0xA9, 0xBD: 0xA9, 0xB9: 0xA9, 0xA1: 0xA9, 0xB1: 0xA9, 0xA6: 0xA2, 0xB6: 0xA2, 0xAE: 0xA2, 0xBE: 0xA2, 0xA4: 0xA0, 0xB4: 0xA0, 0xAC: 0xA0, 0xBC: 0xA0 };

/**
 * The bytes that take an instruction's effect away, as long as before so that everything else stays in its place: a load
 * brings 0, anything else becomes NOPs. { bytes, what } or null: nothing sensible (a return, a jump, no instruction).
 */
function disarm(bytes, cpu = '6502') {
  if (cpu === '68000' || cpu === '68008') return disarm68000(bytes, cpu);
  if (cpu === '8086') return disarm8086(bytes);
  if (cpu === 'TMS9900') return disarm9900(bytes);
  return cpu === 'Z80' ? disarmZ80(bytes) : cpu === '65C02' ? disarm65C02(bytes) : disarm6502(bytes);
}

function disarm6502(bytes) {
  const op = bytes[0], n = LEN6502(op);
  if (!n || bytes.length < n || op === 0xEA) return null;
  if ([0x00, 0x40, 0x60, 0x4C, 0x6C].includes(op)) return null;          // the program would run on into something else
  if ([0x48, 0x68, 0x08, 0x28].includes(op)) return null;                // PHA PLA PHP PLP come in pairs: the stack would be wrong
  if (LOADS[op]) return { bytes: [LOADS[op], 0, ...Array(n - 2).fill(0xEA)], what: 'loads 0' };
  return { bytes: Array(n).fill(0xEA), what: op === 0x20 ? 'does not call it any more' : 'does nothing' };
}

/** What the 65C02 has more: LDA (zp), and pairs, ways and changes of its own. */
function disarm65C02(bytes) {
  const r = mos.table('65C02').get(bytes[0]);
  if (!r || !r.does || mos.table('6502').has(bytes[0])) return disarm6502(bytes);
  const n = mos.MODES[r.mode][1];
  if (bytes.length < n || ['BRA', 'JMP', 'PHX', 'PHY', 'PLX', 'PLY'].includes(r.name)) return null;
  return r.name === 'LDA' ? { bytes: [0xA9, 0], what: 'loads 0' } : { bytes: Array(n).fill(0xEA), what: 'does nothing' };
}

/** The same for the Z80, where a one-byte load has no room for a 0: XOR A does it for A, with the flags. */
function disarmZ80(bytes) {
  const r = z80.decode(bytes);
  if (!r || (r.extra && r.name === 'NOP')) return null;
  const n = r.size, fill = (...b) => [...b, ...Array(n - b.length).fill(0)], { name, form } = r;
  if (['NOP', 'HALT', 'RETI', 'RETN', 'DI', 'EI', 'IM', 'EX', 'EXX', 'PUSH', 'POP', 'RST', 'IN'].includes(name)) return null;   // pairs, bytes behind an RST, a keyboard where 0 is "all keys"
  if (/^(JP|JR|RET)$/.test(name) && !/^(N?Z|N?C|PO|PE|P|M)(,|$)/.test(form)) return null;                    // the program would run on into something else
  if (/\bSP$|^SP\b/.test(form) && !/^(HL|IX|IY),SP$|^\(\$/.test(form)) return null;                         // the stack would be somewhere else
  const load = name === 'LD' && /^(\w+),\(/.exec(form);
  if (load) {
    const to = load[1], pair = { BC: [0x01], DE: [0x11], HL: [0x21], IX: [0xDD, 0x21], IY: [0xFD, 0x21] }[to];
    if (pair) return { bytes: fill(...pair, 0, 0), what: 'loads 0' };
    if (n > 1) return { bytes: fill(0x06 | 'BCDEHL.A'.indexOf(to) << 3, 0), what: 'loads 0' };
    return to === 'A' ? { bytes: [0xAF], what: 'A = 0, the flags change too' } : null;
  }
  return { bytes: fill(), what: name === 'CALL' ? 'does not call it any more' : 'does nothing' };
}

/**
 * The 68000: a load into a data register becomes CLR, which is always one word long. What moves an address register on the way,
 * (A0)+ or -(A0), goes on moving it, else a loop that waits for that address would never end. Address registers are left
 * alone: a pointer that is 0 or old does more harm than the instruction.
 */
function disarm68000(bytes, cpu) {
  const r = m68k.decode(bytes, null, cpu);
  if (!r || !r.name || r.size > bytes.length) return null;
  const { name, form, size } = r, fill = (...w) => { const b = w.flatMap((x) => [x >> 8, x & 255]); while (b.length < size) b.push(0x4E, 0x71); return b; };
  if (/^(NOP|BRA|JMP|RTS|RTE|RTR|TRAPV?|STOP|RESET|ILLEGAL|LINE-[AF]|LINK|UNLK|PEA|LEA|MOVEA|EXG|SWAP|CMPM)$/.test(name)) return null;       // the path, the stack, pointers, pairs
  if (/\b(SR|USP)\b|A7(,|$)|\(A7\)\+|-\(A7\)/.test(form)) return null;                    // the stack would be somewhere else, or the machine's state
  const steps = [...form.matchAll(/-\(A(\d)\)|\(A(\d)\)\+/g)];
  if (name === 'MOVEM') return steps.length || !r.writes ? null : { bytes: fill(), what: 'does nothing' };
  if (steps.length > 1) return null;
  const load = name === 'MOVE' && /^(?:\$|.*\().*,D(\d)$/.exec(form);
  if (load) return steps.length ? null : { bytes: fill(0x4200 | r.s << 6 | Number(load[1])), what: 'loads 0' };
  if (steps.length) {
    const [, down, up] = steps[0], n = /^(MUL|DIV|CHK)/.test(name) ? 2 : [1, 2, 4][r.s || 0];
    return { bytes: fill(0x5088 | (n & 7) << 9 | (down ? 0x100 : 0) | Number(down || up)), what: `only moves A${down || up} on` };
  }
  return { bytes: fill(), what: name === 'JSR' || name === 'BSR' ? 'does not call it any more' : 'does nothing' };
}

/**
 * The TMS9900: a load becomes a 0 with the flags of a 0 (LI, or the register minus itself), what moves a register on, *R1+, goes on
 * moving it. R10 is the stack of the C programs and R11 the way back: what changes them or puts R11 away stays as it is.
 */
function disarm9900(bytes) {
  const r = ti.decode(bytes);
  if (!r || !r.name) return null;
  const { name, s, d, x, size } = r, fill = (...w) => { const b = w.flatMap((v) => [v >> 8, v & 255]); while (b.length < size) b.push(0x10, 0x00); return b; };
  if (/^(NOP|JMP|B|X|RTWP|LWPI|LIMI|IDLE|RSET|CKON|CKOF|LREX|STWP|SWPB|STCR|TB)$/.test(name)) return null;       // the path, the registers' place, the interrupts, pairs, keys where 0 is "pressed"
  const to = d || (r.gen === 'g' ? s : null), goes = to && to.t === 0 ? [to.r] : /^(XOR|MPY|DIV)$/.test(name) ? [x, x + (name === 'XOR' ? 0 : 1)] : ['R', 'R,n'].includes(r.gen) ? [x] : [];
  const steps = [s, d].filter((o) => o && o.t === 3);
  if (!/^(BL|BLWP|C|CB|CI)$/.test(name) && goes.some((n) => n === 10 || n === 11)) return null;
  if (steps.length > 1 || steps.some((o) => o.r === 10) || (/^MOV/.test(name) && s.t === 0 && s.r === 11)) return null;
  const load = /^MOV/.test(name) && s.t && d.t === 0;
  if (load && steps.length) return null;
  if (load && name === 'MOVB') return { bytes: fill(0x7000 | d.r * 65), what: 'loads 0' };                      // SB Rn,Rn: the low byte stays
  if (load) return { bytes: size > 2 ? fill(0x0200 | d.r, 0) : fill(0x6000 | d.r * 65), what: 'loads 0' };
  if (steps.length) return { bytes: fill((steps[0].byte ? 0x0580 : 0x05C0) | steps[0].r), what: `only moves R${steps[0].r} on` };
  return { bytes: fill(), what: /^(BL|BLWP|XOP)$/.test(name) ? 'does not call it any more' : 'does nothing' };
}

/** The 8086 and what the 286 has more in real mode. */
function disarm8086(bytes) {
  const n = x86.length(bytes);
  if (!n || n > bytes.length) return null;
  let i = 0;
  while ([0x26, 0x2E, 0x36, 0x3E, 0xF0, 0xF2, 0xF3].includes(bytes[i])) i++;
  const op = bytes[i], reg = bytes[i + 1] >> 3 & 7, isReg = bytes[i + 1] >= 0xC0, rm = bytes[i + 1] & 7, fill = (...b) => [...b, ...Array(n - b.length).fill(0x90)];
  if (op === 0x90 || op === 0x0F || (op >= 0xD8 && op <= 0xDF) || op === 0x9B) return null;                  // the protected mode, the coprocessor
  if ([0xE9, 0xEA, 0xEB, 0xC2, 0xC3, 0xCA, 0xCB, 0xCF, 0xF4, 0xCC, 0xCD, 0xCE].includes(op)) return null;     // the program would run on into something else; INT: some do not come back
  if ((op >= 0x50 && op <= 0x61) || (op < 0x20 && (op & 6) === 6) || [0x68, 0x6A, 0x8F, 0x9C, 0x9D, 0xC8, 0xC9].includes(op)) return null;      // the stack: pairs
  if ([0x8E, 0xC4, 0xC5, 0x8D, 0xFA, 0xFB, 0xFC, 0xFD].includes(op)) return null;                         // segments and pointers, the interrupts, the direction
  if (op === 0x86 || op === 0x87 || (op > 0x90 && op < 0x98) || [0xE4, 0xE5, 0xEC, 0xED, 0x6C, 0x6D].includes(op)) return null;     // exchanges come in pairs; a port where 0 may be "pressed"
  if (op === 0xFF && reg > 3) return null;                                                                // JMP, PUSH
  const toSp = (op & 0xC4) === 0 && op < 0x40 && (op & 1) ? ((op & 2) ? reg === 4 : isReg && rm === 4)     // ADD to CMP with SP
    : op === 0x44 || op === 0x4C || op === 0xBC || ([0x8B, 0x69, 0x6B].includes(op) && reg === 4) || ([0x81, 0x83, 0x89, 0x8C, 0xC7, 0xF7, 0xFF, 0xC1, 0xD1, 0xD3].includes(op) && isReg && rm === 4);
  if (toSp) return null;
  if (op === 0xA0) return { bytes: fill(0xB0, 0), what: 'loads 0' };
  if (op === 0xA1) return { bytes: fill(0xB8, 0, 0), what: 'loads 0' };
  if (op === 0x8A && !isReg) return { bytes: fill(0xB0 | reg, 0), what: 'loads 0' };
  if (op === 0x8B && !isReg) return n > 2 ? { bytes: fill(0xB8 | reg, 0, 0), what: 'loads 0' } : { bytes: [0x31, 0xC0 | reg * 9], what: `${['AX', 'CX', 'DX', 'BX', 'SP', 'BP', 'SI', 'DI'][reg]} = 0, the flags change too` };
  return { bytes: fill(), what: op === 0xE8 || op === 0x9A || (op === 0xFF && (reg === 2 || reg === 3)) ? 'does not call it any more' : 'does nothing' };
}

/** The changes made, newest last: each can be taken back unless a later one touched the same bytes. */
class Changes {
  constructor() { this.list = []; this.next = 1; }

  /** write(addr, bytes) and read(addr, n) work on the machine. What the memory does not take is an error. */
  async apply(addr, bytes, read, write, note = '') {
    const old = await read(addr, bytes.length);
    if (!old || old.length !== bytes.length) throw new Error(`${hex(addr)} could not be read`);
    await write(addr, bytes);
    const now = await read(addr, bytes.length);
    if (!now || now.some((b, i) => b !== bytes[i])) throw new Error(`${hex(addr)} did not take the change (ROM, or the program wrote there again at once)`);
    const c = { id: this.next++, addr, old: Array.from(old), bytes: Array.from(bytes), note };
    this.list.push(c);
    return c;
  }

  async undo(id, write) {
    const i = this.list.findIndex((c) => c.id === id), c = this.list[i];
    if (!c) throw new Error('that change is not in the list any more');
    const later = this.list.slice(i + 1).find((x) => x.addr < c.addr + c.bytes.length && c.addr < x.addr + x.bytes.length);
    if (later) throw new Error(`take back the later change at ${hex(later.addr)} first`);
    await write(c.addr, c.old);
    this.list.splice(i, 1);
    return c;
  }

  rows() { return this.list.map((c) => ({ id: c.id, address: hex(c.addr), old: bytesText(c.old), now: bytesText(c.bytes), note: c.note })); }

  /** For a freeze, and back: with the frozen memory come the changes that were in it. */
  save() { return this.list.map(({ addr, old, bytes, note }) => ({ addr, old, bytes, note })); }
  load(saved) {
    const isBytes = (b) => Array.isArray(b) && b.length > 0 && b.every((x) => Number.isInteger(x) && x >= 0 && x < 256);
    this.list = saved.filter((c) => Number.isInteger(c.addr) && isBytes(c.old) && isBytes(c.bytes) && c.old.length === c.bytes.length)
      .map((c) => ({ id: this.next++, addr: c.addr, old: c.old, bytes: c.bytes, note: String(c.note || '') }));
  }

  /** The emulator started again: its memory is new, nothing to take back. */
  forget() { this.list = []; }
}

module.exports = { MACHINES, HOWS, snapshot, search, valueAt, parseBytes, parseAddress, bytesText, refuse, disarm, underText, Changes, hex, hiddenIn, isHidden };
