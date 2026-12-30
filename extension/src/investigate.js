// The Investigator of the inspector: finds where a program keeps a value without its source (lives, energy, a
// score), changes memory and takes the changes back, and disarms an instruction. What the Turbo Freezer did on a
// real Atari XL, for any program in the emulator. Works on bytes a kit's server gave. No VS Code in here.
'use strict';
const z80 = require('./cpuz80');

// where programs keep their values, per machine; hardware registers are no memory: what is read there is not what was
// written. bank: the kit's name for the RAM where a ROM can lie over it: searches and changes go to the RAM, and an
// instruction in the ROM cannot be disarmed. rom: always there, no RAM under it. hidden: the kit cannot look under a ROM,
// only say that one lies there now. The other machines follow when they are tested.
const MACHINES = {
  'atari-xl': { ram: [[0x0000, 0xBFFF]], hardware: [[0xD000, 0xD7FF]], cpu: '6502', block: 4096 },
  c64: { ram: [[0x0002, 0xCFFF], [0xE000, 0xFFFF]], hardware: [[0x0000, 0x0001], [0xD000, 0xDFFF]], cpu: '6502', block: 4096, bank: 'ram' },
  'zx-spectrum': { ram: [[0x4000, 0xFFFF]], hardware: [], rom: [[0x0000, 0x3FFF]], cpu: 'Z80', block: 4096 },
  cpc: { ram: [[0x0000, 0x3FFF], [0x4000, 0xBFFF], [0xC000, 0xFFFF]], hardware: [], cpu: 'Z80', block: 16384, bank: 'ram', hidden: true,
    noFreeze: 'CPCSyntaxError can load a snapshot over its interface, but not save one' },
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

const at = (image, addr, size) => {
  let v = 0;
  for (let i = size - 1; i >= 0; i--) v = v * 256 + image.bytes[addr - image.from + i];
  return v;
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
 * value: for "is". Gives the new round; hits = addresses, sorted.
 */
function search(last, images, how, value, size) {
  const h = HOWS[how];
  if (!h) throw new Error(`no such search: ${how}`);
  size = last ? last.size : size === 2 ? 2 : 1;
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
      for (let a = img.from; a + size <= img.from + img.bytes.length; a++) if (h.test(at(img, a, size), 0, value)) hits.push(a);
    } else {
      const was = last.images[i];
      for (const a of last.hits) if (a >= img.from && a + size <= img.from + img.bytes.length && h.test(at(img, a, size), at(was, a, size), value)) hits.push(a);
    }
  });
  return { size, images: keep, hits };
}

/** The value a round saw at an address. */
function valueAt(round, addr) {
  const img = round.images.find((x) => x.bytes && addr >= x.from && addr + round.size <= x.from + x.bytes.length);
  return img ? at(img, addr, round.size) : null;
}

const hex = (n, w = 4) => `$${n.toString(16).toUpperCase().padStart(w, '0')}`;
const bytesText = (b) => Array.from(b, (x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');

/** "A9 00 EA", "$A9,$00" -> bytes; "=9" -> the value 9 in size bytes. Throws when it is neither. */
function parseBytes(text, size = 1) {
  const t = String(text).trim(), n = /^=\s*(\d+|\$[0-9a-f]+)$/i.exec(t);
  if (n) {
    let v = n[1][0] === '$' ? parseInt(n[1].slice(1), 16) : Number(n[1]);
    if (v >= 256 ** size) size = v < 65536 ? 2 : 0;
    if (!size) throw new Error(`${n[1]} does not fit into 2 bytes`);
    const out = [];
    for (let i = 0; i < size; i++) { out.push(v & 255); v = Math.floor(v / 256); }
    return out;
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
  if (addr < 0 || addr + n > 0x10000) return 'that is outside the memory';
  for (const [from, to] of m.rom || []) if (addr <= to && addr + n > from) return `${hex(from)} to ${hex(to)} are the ROM: nothing can be changed there`;
  for (const [from, to] of m.hardware) if (addr <= to && addr + n > from) return `${hex(from)} to ${hex(to)} are hardware registers: change the instruction that reads them instead`;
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
  return cpu === 'Z80' ? disarmZ80(bytes) : disarm6502(bytes);
}

function disarm6502(bytes) {
  const op = bytes[0], n = LEN6502(op);
  if (!n || bytes.length < n || op === 0xEA) return null;
  if ([0x00, 0x40, 0x60, 0x4C, 0x6C].includes(op)) return null;          // the program would run on into something else
  if ([0x48, 0x68, 0x08, 0x28].includes(op)) return null;                // PHA PLA PHP PLP come in pairs: the stack would be wrong
  if (LOADS[op]) return { bytes: [LOADS[op], 0, ...Array(n - 2).fill(0xEA)], what: 'loads 0' };
  return { bytes: Array(n).fill(0xEA), what: op === 0x20 ? 'does not call it any more' : 'does nothing' };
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

module.exports = { MACHINES, HOWS, snapshot, search, valueAt, parseBytes, parseAddress, bytesText, refuse, disarm, Changes, hex, hiddenIn, isHidden };
