// The (?) page of the inspector: a machine in short (CPU, picture, sound, ...) and its memory map, each line with the book
// and page it comes from. Own words; the books are not part of the workbench. Books' own page numbers, "PDF" where the scan
// counts differently. The other machines follow when their CPU's help is there (cpuhelp.js). No VS Code in here.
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
  systembuch: { title: 'Das Schneider CPC Systembuch', find: /cpc.*systembuch/i },
  firmware: { title: 'The Amstrad CPC Firmware Guide', find: /cpc.*firmware/i },
  m4: { title: "README of the CPC kit, the M4's ports", find: null },
  ula: { title: 'The ZX Spectrum ULA', find: /zx spectrum ula/i },
  zxrom: { title: 'The Complete Spectrum ROM Disassembly', find: /spectrum rom disassembly/i },
  next: { title: 'ZX Spectrum Next Assembler Developer Guide', find: /spectrum next assembler/i },
  spectranet: { title: "Fuse's spectranet.c, in the kit", find: null },
};
const at = (book, page = null, pdf = page) => ({ book, page, pdf });

// ports (Z80): [name, what is there, title, source, does a port number (IN A,(n)) belong to it]; restarts (Z80): what RST calls, by address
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
  cpc: {
    overview: [
      ['CPU', 'Z80A at 4 MHz. The gate array reads the picture first and lets the Z80 at the memory once in a microsecond: every instruction takes whole microseconds', at('systembuch', '119', '123')],
      ['Picture', '160 x 200 points in 16 colours, 320 x 200 in 4, or 640 x 200 in 2, of a palette of 27; characters are drawn as points', at('systembuch', '16-17', '20-21')],
      ['Moving objects', 'none in the hardware: the program draws them', at('systembuch', '16', '20')],
      ['Sound', 'AY-3-8912: 3 channels and noise. It has no port of its own: a program reaches it through the 8255 ($F4xx, $F6xx)', at('systembuch', '135', '139')],
      ['Joysticks', 'they are keys of the keyboard; the second one shares its lines with keys of the main block', at('systembuch', '219', '223')],
      ['Interrupts', '300 a second from the gate array, one of them always at the start of the vertical blank; mode 1, $0038', at('systembuch', '127, 162', '131, 166')],
      ['Second registers', "BC' and the carry of AF' belong to the system while interrupts are allowed: DI before EXX or EX AF,AF'", at('systembuch', '240', '244')],
      ['ROMs', 'a write always goes to the RAM, also while a ROM is read there', at('systembuch', '162', '166')],
    ],
    areas: [
      [0x0000, 0x003F, 'Restarts', 'the routines behind RST, the same in ROM and RAM; $0030-$0037 is free for a program', at('firmware', '38-40'), 'system'],
      [0x0040, 0x3FFF, 'RAM or ROM', 'BASIC programs begin at $0170. While a routine of the system runs, its ROM is read here', at('firmware', '8')],
      [0x4000, 0x7FFF, 'RAM', 'free; on the 6128 one of 4 more blocks of 16 KB can lie here', at('systembuch', '637', '643')],
      [0x8000, 0xA6FB, 'RAM', 'free up to HIMEM ($AE5E on the 6128, $AE7B on the 464); extension ROMs like the M4 lower it', at('firmware', '8, 15')],
      [0xA6FC, 0xABFF, 'AMSDOS', 'buffers of the disk system, below them those of extension ROMs', at('firmware', '9-12'), 'system'],
      [0xAC00, 0xB0FF, 'BASIC', "BASIC's variables; a program that does not go back to BASIC can take them", at('firmware', '12-17'), 'system'],
      [0xB100, 0xB8FF, 'Firmware', "the firmware's variables; other places on the 464", at('firmware', '17-28'), 'system'],
      [0xB900, 0xBDFF, 'Jump blocks', 'CALLs for programs: $BB00 keyboard, $BB4E text, $BBBA graphics, $BBFF screen, $BC65 disk and tape, $BCA7 sound, $BCC8 kernel, $BD13 machine', at('firmware', '28'), 'system'],
      [0xBE00, 0xBE7F, 'AMSDOS', 'its variables that never move, from $BE40', at('firmware', '28-29'), 'system'],
      [0xBE80, 0xBFFF, 'Stack', 'grows down from $BFFF', at('firmware', '29')],
      [0xC000, 0xFFFF, 'Screen', '80 bytes a line, 8 lines of points $0800 apart. A read can give a ROM: BASIC, AMSDOS or an extension', at('firmware', '30')],
    ],
    ports: [
      ['$7Fxx', 'Gate array', 'colours, picture mode, ROMs on and off, the interrupt counter; on the 6128 also the blocks of RAM', at('systembuch', '165-169', '169-173')],
      ['$BCxx $BDxx', 'CRTC 6845', '$BC selects a register, $BD writes it: size and place of the picture, scrolling', at('systembuch', '638', '644')],
      ['$DFxx', 'ROM select', 'which ROM is read at $C000: 0 BASIC, 7 AMSDOS', at('systembuch', '129, 638', '133, 644')],
      ['$EFxx', 'Printer', '', at('systembuch', '638', '644')],
      ['$F4xx', '8255 port A', 'data of the sound chip; the keyboard comes through it too', at('systembuch', '126, 135', '130, 139')],
      ['$F5xx', '8255 port B', 'bit 0: vertical blank; printer busy, tape. Never make it an output', at('systembuch', '127-129', '131-133')],
      ['$F6xx', '8255 port C', 'bits 6 and 7: what the sound chip does; the line of the keyboard, the tape motor', at('systembuch', '135', '139')],
      ['$F7xx', '8255 control', 'which ports are inputs', at('systembuch', '638', '644')],
      ['$FA7E $FB7E $FB7F', 'Disk', 'motor; status and data of the disk controller', at('systembuch', '178, 180', '182, 184')],
      ['$FC00 $FE00', 'M4 card', '$FE00 takes the bytes of a command, a write to $FC00 starts it', at('m4')],
    ],
    portOf: null,
    restarts: {
      0x00: ['resets the computer', '38'], 0x08: ['LOW JUMP: the 2 bytes behind it are the address of a routine in the lower ROM, bits 14 and 15 switch the ROMs', '38'],
      0x10: ['SIDE CALL: the 2 bytes behind it are the address of a routine in a neighbour ROM', '38'], 0x18: ['FAR CALL: the 2 bytes behind it point to 3 bytes, address and ROM', '39'],
      0x20: ['RAM LAM: A = the byte at HL, always from the RAM', '39'], 0x28: ['FIRM JUMP: the 2 bytes behind it are the address to jump to, with the lower ROM on', '40'],
      0x30: ['free for the program', '40'], 0x38: ['the interrupt; not for programs', '40'],
    },
    restartBook: 'firmware',
  },
  'zx-spectrum': {
    overview: [
      ['CPU', 'Z80A at 3.5 MHz. The ULA stops it at $4000-$7FFF and at port $FE while it draws the picture: fast code belongs above $8000', at('ula', '187, 198', '210, 221')],
      ['Picture', 'ULA: 256 x 192 points; each block of 8 x 8 has two of 8 colours, bright or not, and can flash', at('ula', '106-107', '129-130')],
      ['Moving objects', 'none in the hardware: the program draws them', at('ula', '75', '98')],
      ['Sound', 'a loudspeaker: bit 4 of port $FE moves it. The program makes the tone by its timing', at('ula', '215', '238')],
      ['Keyboard', 'port $FE: the high byte selects half a row (its bit is 0), bits 0 to 4 are the keys, 0 = pressed', at('ula', '210-211', '233-234')],
      ['Interrupts', '50 a second, mode 1, $0038: the ROM counts FRAMES and reads the keyboard. For an own routine take mode 2', at('ula', '224', '247')],
      ['IY', 'stays $5C3A while the ROM works: a program that changes it holds the interrupts off or uses mode 2', at('zxrom', '60', '69')],
    ],
    areas: [
      [0x0000, 0x3CFF, 'ROM', 'the system and BASIC. The Spectranet puts its own memory in its place while it works', at('ula', '79', '102'), 'rom'],
      [0x3D00, 0x3FFF, 'Character set', 'the 96 characters from the space on, 8 bytes each', at('zxrom', '221', '230'), 'rom'],
      [0x4000, 0x57FF, 'Screen', '32 bytes a line of points, the lines in three thirds, not one after the other', at('ula', '138', '161')],
      [0x5800, 0x5AFF, 'Colours', '768 bytes, one for each block: ink, paper, bright, flash', at('ula', '107, 138', '130, 161')],
      [0x5B00, 0x5BFF, 'Printer buffer', 'free without a printer', at('zxrom', '45, 49', '54, 58')],
      [0x5C00, 0x5CB5, 'System variables', 'of the ROM and BASIC', at('zxrom', '60', '69'), 'system'],
      [0x5CB6, 0x7FFF, 'RAM', 'channels, then the BASIC program and its variables. Slower while the picture is drawn', at('zxrom', '60', '69')],
      [0x8000, 0xFF57, 'RAM', 'free, at full speed (48K only)', at('ula', '80', '103')],
      [0xFF58, 0xFFFF, 'Own characters', 'the 21 user-defined graphics A to U; else free', at('zxrom', '60', '69')],
    ],
    ports: [
      ['$FE', 'ULA', 'write: bits 0-2 border, 3 tape (MIC), 4 loudspeaker. Read: bits 0-4 keys, 6 tape (EAR). It answers at every even port', at('ula', '216', '239')],
      ['$1F', 'Joystick', 'with a Kempston interface', at('next', '30', '35')],
      ['$3B', 'Spectranet', '$003B and $013B: its pages; $023B trap, $033B control', at('spectranet')],
    ],
    portOf: (n) => (n % 2 === 0 ? 0 : n === 0x1F ? 1 : n === 0x3B ? 2 : -1),
    restarts: {
      0x00: ['resets the computer', '1', '10'], 0x08: ['error report: the byte behind it is its number', '1-2', '10-11'], 0x10: ['prints the character in A', '1', '10'],
      0x18: ["A = BASIC's character now", '1', '10'], 0x20: ["A = BASIC's next character", '1', '10'], 0x28: ['the calculator: the bytes behind it are its commands, up to $38', '1', '10'],
      0x30: ['makes BC bytes of free work space', '1', '10'], 0x38: ['the interrupt: counts FRAMES, reads the keyboard', '1-2', '10-11'],
    },
    restartBook: 'zxrom',
  },
};

const knows = (machine) => Object.hasOwn(MACHINES, machine);

/** The line of the memory map an address is in: { from, to, name, text, kind }, or null. */
function where(machine, addr) {
  const a = knows(machine) && MACHINES[machine].areas.find(([from, to]) => addr >= from && addr <= to);
  return a ? { from: a[0], to: a[1], name: a[2], text: a[3], kind: a[5] || 'ram' } : null;
}

/** What a port of IN A,(n) and OUT (n),A is, where the low byte says it: "port $FE: ULA", or ''. */
function port(machine, n) {
  const m = knows(machine) && MACHINES[machine], i = m && m.portOf ? m.portOf(n) : -1;
  return i >= 0 ? `port ${m.ports[i][0]}: ${m.ports[i][1]}, ${m.ports[i][2]}` : '';
}

/** What RST calls there, in words of the machine, or ''. */
function restart(machine, addr) {
  const r = knows(machine) && (MACHINES[machine].restarts || {})[addr];
  return r ? r[0] : '';
}

/**
 * help(machine, { segments, pc, files }) -> { overview: [{ what, text, source }], map: [{ from, to, name, text, kind, source, yours, pc }] }
 * segments: the program's ([{ name, start, end }], end included; memory.cc65Segments); pc: where the machine stands, or null;
 * files: books found in the library folder, book -> PDF. source: { text, book when its PDF is there }.
 */
function help(machine, { segments = [], pc = null, files = {} } = {}) {
  if (!knows(machine)) return null;
  const source = (s) => ({ text: `${BOOKS[s.book].title}${!s.pdf ? '' : !s.page ? `, PDF ${s.pdf}` : s.page === s.pdf ? `, p. ${s.page}` : `, p. ${s.page} (PDF ${s.pdf})`}`, book: files[s.book] ? s.book : null });
  return {
    overview: MACHINES[machine].overview.map(([what, text, s]) => ({ what, text, source: source(s) })),
    ports: [...(MACHINES[machine].ports || []).map(([ports, name, text, s]) => ({ ports, name, text, source: source(s) }))],
    restarts: Object.entries(MACHINES[machine].restarts || {}).map(([a, [text, ...p]]) => ({ name: `RST $${Number(a).toString(16).toUpperCase().padStart(2, '0')}`, text, source: source(at(MACHINES[machine].restartBook, ...p)) })),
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
      if (/\.pdf$/i.test(e.name)) for (const [k, b] of Object.entries(BOOKS)) if (!files[k] && b.find && b.find.test(e.name)) files[k] = f;
    }
  };
  if (dir) look(dir, 3);
  return files;
}

module.exports = { BOOKS, MACHINES, knows, where, port, restart, help, library };
