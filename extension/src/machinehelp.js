// The (?) page of the inspector: a machine in short (CPU, picture, sound, ...) and its memory map, each line with the book
// and page it comes from. Own words; the books are not part of the workbench. Books' own page numbers, "PDF" where the scan
// counts differently. The other machines follow when their CPU's help is there. No VS Code in here.
'use strict';
const fs = require('fs');
const path = require('path');
const { hex } = require('./symbols');

// find: how a PDF of the book is called, for the folder of the setting retroWorkbench.libraryFolder
const BOOKS = {
  c64: { title: "Commodore 64 Programmer's Reference Guide", find: /commodore 64 programmer.*reference/i },
  c64service: { title: 'C64/C64C Service Manual', find: /c64.*service manual/i },
  apple: { title: 'Apple IIe Technical Reference Manual', find: /apple (ii|\/\/)e technical reference/i },
  inside: { title: 'Inside the Apple IIe', find: /inside the apple/i },
  intern: { title: 'ATARI 600XL/800XL Intern', find: /600xl.*800xl.*intern/i },
  profibuch: { title: 'Das ATARI Profibuch', find: /atari.*profibuch/i },
};
const at = (book, page, pdf) => ({ book, page, pdf });

// overview: [what, text, source]; areas: [from, to, name, what is there, source, kind (io, rom: a ROM or RAM, system)]
const MACHINES = {
  'atari-xl': {
    overview: [
      ['CPU', '6502C ("SALLY") at 1.77 MHz (PAL). ANTIC stops it while it reads the picture from the memory: a program without a picture runs faster', at('intern', '38-40', '40-42')],
      ['Picture', 'ANTIC follows a display list, a program of its own; GTIA makes the colours: 40 x 24 characters, up to 320 x 192 points, 128 colours', at('intern', '39', '41')],
      ['Moving objects', '4 players, 8 points wide and as high as the picture, and 4 missiles; GTIA notes every collision', at('profibuch', '195', '207')],
      ['Sound', 'POKEY: 4 channels, or 2 with 16 bits', at('intern', '154', '156')],
      ['Joysticks', 'PIA port A at $D300, the fire buttons in GTIA; the system copies them to $0278 and $0284 every frame', at('intern', '42', '44')],
      ['Interrupts', 'NMI: display list and vertical blank (ANTIC). IRQ: keyboard, timers and serial bus (POKEY)', at('profibuch', '99', '111')],
      ['Shadows', 'the system copies its variables into the chips every frame ($02C4 into $D016): change the variable, or the change lasts one frame', at('profibuch', '99', '111')],
    ],
    areas: [
      [0x0000, 0x007F, 'Zero page', "the system's variables", at('profibuch', '3', '15'), 'system'],
      [0x0080, 0x00FF, 'Zero page', "for programs, or BASIC's variables", at('profibuch', '3', '15')],
      [0x0100, 0x01FF, 'Stack', 'grows down from $01FF', at('profibuch', '22', '34')],
      [0x0200, 0x047F, 'System variables', 'vectors, shadow registers of the chips, IOCBs from $0340, cassette buffer', at('profibuch', '3-52', '15-64'), 'system'],
      [0x0480, 0x057F, 'Free', 'BASIC uses it', at('profibuch', '53', '65')],
      [0x0580, 0x05FF, 'Free', "buffer of the ROM's floating point routines", at('profibuch', '53', '65')],
      [0x0600, 0x06FF, 'Page 6', 'left to programs by the system and BASIC', at('profibuch', '53', '65')],
      [0x0700, 0x1FFF, 'RAM', 'DOS lies here when one is loaded; MEMLO ($02E7) says where the free memory begins', at('intern', '63', '65')],
      [0x2000, 0x7FFF, 'RAM', 'free. The self-test ROM can be switched to $5000-$57FF', at('intern', '55', '57')],
      [0x8000, 0x9FFF, 'RAM', 'free, or a cartridge', at('intern', '56', '58')],
      [0xA000, 0xBFFF, 'RAM or BASIC', 'BASIC ROM or a cartridge; without them RAM, with the normal text screen at $BC40', at('intern', '56', '58'), 'rom'],
      [0xC000, 0xCFFF, 'System ROM', 'RAM lies under it (port B at $D301, bit 0)', at('intern', '55', '57'), 'rom'],
      [0xD000, 0xD0FF, 'GTIA', 'colours, players and missiles, collisions, fire buttons, console keys', at('intern', '63', '65'), 'io'],
      [0xD100, 0xD1FF, 'Parallel bus', 'devices at the expansion bus', at('intern', '63', '65'), 'io'],
      [0xD200, 0xD2FF, 'POKEY', 'sound, keyboard, timers, serial bus, random numbers', at('intern', '63', '65'), 'io'],
      [0xD300, 0xD3FF, 'PIA', 'joysticks; port B switches the ROMs', at('intern', '63', '65'), 'io'],
      [0xD400, 0xD4FF, 'ANTIC', 'display list, scrolling, WSYNC, NMI', at('intern', '63', '65'), 'io'],
      [0xD500, 0xD5FF, 'Cartridge control', 'switches the banks of a cartridge', at('intern', '63', '65'), 'io'],
      [0xD600, 0xD7FF, 'Not used', '', at('intern', '63', '65'), 'io'],
      [0xD800, 0xDFFF, 'System ROM', 'floating point routines; RAM under it', at('intern', '63', '65'), 'rom'],
      [0xE000, 0xE3FF, 'Character set', 'the standard one, in the ROM; RAM under it', at('intern', '257', '259'), 'rom'],
      [0xE400, 0xFFFF, 'System ROM', 'jump table for programs from $E450; vectors of NMI, reset and IRQ at $FFFA; RAM under it', at('profibuch', '80', '92'), 'rom'],
    ],
  },
  c64: {
    overview: [
      ['CPU', '6510: a 6502 with a port at $0000 and $0001, which switches the ROMs', at('c64', '260', '282')],
      ['Clock', '0.98 MHz (PAL) or 1.02 MHz (NTSC)', at('c64service', null, '28')],
      ['Picture', 'VIC-II: 40 x 25 characters or 320 x 200 points, 16 colours', at('c64', '100', '122')],
      ['Moving objects', '8 sprites; the VIC-II shows them and notes every collision', at('c64', '131', '153')],
      ['Sound', 'SID: 3 voices, each with waveform and envelope, and one filter', at('c64', '184', '206')],
      ['Joysticks', 'CIA 1: port 2 at $DC00, port 1 at $DC01, shared with the keyboard; a pressed direction is 0', at('c64', '343-344', '365-366')],
      ['Interrupts', 'IRQ: VIC-II (raster, sprites) and CIA 1; the vector for programs is $0314. NMI: CIA 2 and the RESTORE key', at('c64', '319-320', '341-342')],
      ['ROMs', 'every ROM lies over RAM: a program writes into the RAM even while it reads the ROM', at('c64', '261', '283')],
    ],
    areas: [
      [0x0000, 0x0001, 'CPU port', 'bits 0 to 2 of $0001 switch BASIC, KERNAL and the I/O chips', at('c64', '260', '282'), 'io'],
      [0x0002, 0x00FF, 'Zero page', 'BASIC and KERNAL; a program without BASIC can take most of it', at('c64', '310-320', '332-342'), 'system'],
      [0x0100, 0x01FF, 'Stack', 'grows down from $01FF', at('c64', '214', '236')],
      [0x0200, 0x03FF, 'System variables', 'vectors from $0300 ($0314 = IRQ), cassette buffer $033C-$03FB', at('c64', '319-320', '341-342'), 'system'],
      [0x0400, 0x07FF, 'Screen', '40 x 25 characters; sprite pointers at $07F8. The VIC-II can look elsewhere', at('c64', '320', '342')],
      [0x0800, 0x9FFF, 'RAM', 'BASIC programs begin at $0801. A cartridge can lie at $8000', at('c64', '320', '342')],
      [0xA000, 0xBFFF, 'RAM or BASIC', 'the BASIC ROM; RAM under it', at('c64', '260-262', '282-284'), 'rom'],
      [0xC000, 0xCFFF, 'RAM', 'free', at('c64', '262', '284')],
      [0xD000, 0xD3FF, 'VIC-II', 'picture, sprites, raster interrupt', at('c64', '262', '284'), 'io'],
      [0xD400, 0xD7FF, 'SID', 'sound; paddles, a random number', at('c64', '262', '284'), 'io'],
      [0xD800, 0xDBFF, 'Colour RAM', 'one colour for each character, 4 bits', at('c64', '262', '284'), 'io'],
      [0xDC00, 0xDCFF, 'CIA 1', 'keyboard, joysticks, timers, IRQ', at('c64', '262', '284'), 'io'],
      [0xDD00, 0xDDFF, 'CIA 2', "serial bus, user port, the VIC-II's 16 KB bank, NMI", at('c64', '262', '284'), 'io'],
      [0xDE00, 0xDFFF, 'Expansion port', 'for cartridges', at('c64', '262', '284'), 'io'],
      [0xE000, 0xFFFF, 'KERNAL', "the system's ROM, jump table from $FF81; RAM under it", at('c64', '262', '284'), 'rom'],
    ],
  },
  apple2: {
    overview: [
      ['CPU', '65C02 at 1.02 MHz (enhanced IIe). For every Apple II use only what the 6502 has: the list marks the new instructions', at('apple', '206', '240')],
      ['Picture', 'text 40 or 80 x 24; low resolution 40 x 48 in 16 colours; high resolution 280 x 192 in 6 colours. The lines do not follow each other in the memory', at('apple', '17-23', '51-57')],
      ['Moving objects', 'none in the hardware: the program draws them', at('apple', '17', '51')],
      ['Sound', 'a loudspeaker: every access to $C030 moves it once. The program makes the tone by its timing', at('apple', '38', '72')],
      ['Keyboard', 'a key is at $C000 with bit 7 set; an access to $C010 clears that bit', at('apple', '13', '47')],
      ['Interrupts', 'none without a card: a program counts cycles, or looks at $C019 for the vertical blank', at('apple', '150, 175', '184, 209')],
      ['Switches', 'the chips have hardly any registers: a read or a write at $C0xx switches something, the value does not matter', at('apple', '73', '107')],
    ],
    areas: [
      [0x0000, 0x00FF, 'Zero page', 'Monitor, Applesoft and ProDOS use most of it: save what you take', at('apple', '75-79', '109-113'), 'system'],
      [0x0100, 0x01FF, 'Stack', 'grows down from $01FF', at('apple', '75', '109')],
      [0x0200, 0x02FF, 'Input buffer', 'the line typed in', at('apple', '76', '110'), 'system'],
      [0x0300, 0x03CF, 'Free', 'for short routines', at('apple', '76', '110')],
      [0x03D0, 0x03FF, 'Vectors', 'of ProDOS and the Monitor; $03F0 = BRK, $03F2 = reset, $03FE = IRQ', at('apple', '76, 147', '110, 181'), 'system'],
      [0x0400, 0x07FF, 'Text page 1', 'the text screen, or low resolution; 64 bytes in between belong to the cards', at('apple', '76', '110')],
      [0x0800, 0x0BFF, 'RAM, text page 2', 'free for most programs', at('apple', '76', '110')],
      [0x0C00, 0x1FFF, 'RAM', 'free', at('apple', '74', '108')],
      [0x2000, 0x3FFF, 'RAM, HGR page 1', 'the picture, else free. ProDOS starts SYS programs at $2000', at('apple', '74', '108')],
      [0x4000, 0x5FFF, 'RAM, HGR page 2', 'the second picture, else free', at('apple', '74', '108')],
      [0x6000, 0xBEFF, 'RAM', 'free', at('apple', '74', '108')],
      [0xBF00, 0xBFFF, 'ProDOS', 'its global page; JSR $BF00 calls it', at('inside', '18, 160', '37, 179'), 'system'],
      [0xC000, 0xC0FF, 'Switches', 'keyboard, picture, memory banks, loudspeaker; $C080-$C0FF: the cards', at('apple', '73', '107'), 'io'],
      [0xC100, 0xCFFF, 'ROMs of the cards', 'one page for each slot, $C800-$CFFF shared; or the built-in ROM', at('apple', '132, 141', '166, 175'), 'rom'],
      [0xD000, 0xFFFF, 'Applesoft, Monitor', 'ROM, or 16 KB of RAM in banks, where ProDOS lies', at('apple', '79-81', '113-115'), 'rom'],
    ],
  },
};

const knows = (machine) => Object.hasOwn(MACHINES, machine);

/** The line of the memory map an address is in: { from, to, name, text, kind }, or null. */
function where(machine, addr) {
  const a = knows(machine) && MACHINES[machine].areas.find(([from, to]) => addr >= from && addr <= to);
  return a ? { from: a[0], to: a[1], name: a[2], text: a[3], kind: a[5] || 'ram' } : null;
}

/**
 * help(machine, { segments, pc, files }) -> { overview: [{ what, text, source }], map: [{ from, to, name, text, kind, source, yours, pc }] }
 * segments: the program's ([{ name, start, end }], end included; memory.cc65Segments); pc: where the machine stands, or null;
 * files: books found in the library folder, book -> PDF. source: { text, book when its PDF is there }.
 */
function help(machine, { segments = [], pc = null, files = {} } = {}) {
  if (!knows(machine)) return null;
  const source = (s) => ({ text: `${BOOKS[s.book].title}, ${s.page ? `p. ${s.page} (PDF ${s.pdf})` : `PDF ${s.pdf}`}`, book: files[s.book] ? s.book : null });
  return {
    overview: MACHINES[machine].overview.map(([what, text, s]) => ({ what, text, source: source(s) })),
    map: MACHINES[machine].areas.map(([from, to, name, text, s, kind]) => {
      const in_ = segments.filter((x) => x.start <= to && x.end >= from);
      const a = Math.max(from, Math.min(...in_.map((x) => x.start))), b = Math.min(to, Math.max(...in_.map((x) => x.end)));
      return { from: hex(from), to: hex(to), name, text, kind: kind || 'ram', source: source(s),
        yours: in_.length ? `${hex(a)}-${hex(b)}` : '', pc: pc !== null && pc >= from && pc <= to ? hex(pc) : '' };
    }),
  };
}

/** The books whose PDF lies in the library folder (three folders deep): { book: file }. */
function library(dir) {
  const files = {};
  const look = (d, deep) => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      if (e.name.startsWith('.')) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (deep) look(f, deep - 1); continue; }
      if (/\.pdf$/i.test(e.name)) for (const [k, b] of Object.entries(BOOKS)) if (!files[k] && b.find.test(e.name)) files[k] = f;
    }
  };
  if (dir) look(dir, 3);
  return files;
}

module.exports = { BOOKS, MACHINES, knows, where, help, library };
