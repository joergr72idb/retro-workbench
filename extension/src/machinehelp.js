// The (?) page of the inspector: a machine in short (CPU, picture, sound, ...) and its memory map, each line with the book
// and page it comes from. Own words; the books are not part of the workbench. Books' own page numbers, "PDF" where the scan
// counts differently. No VS Code in here.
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
  amiga: { title: 'Amiga Hardware Reference Manual', find: /amiga hardware reference/i },
  amigakit: { title: 'amiga_mcp.py, in the kit', find: null },
  amigaram: { title: "retrokit.json, the kit's A500", find: null },
  sthardware: { title: 'Engineering Hardware Specification of the Atari ST', find: /engineering hardware spec/i },
  concise: { title: "The Concise Atari ST 68000 Programmer's Reference Guide", find: /concise atari st/i },
  lexikon: { title: 'Programmierlexikon für den Atari ST', find: /programmierlexikon.*atari st/i },
  gemdos: { title: 'Atari GEMDOS Reference Manual', find: /gemdos reference manual/i },
  blitter: { title: 'User Manual for the Atari ST BLiTTER', find: /atari st.*blitter/i },
  qlguide: { title: 'QL Technical Guide', find: /ql technical guide/i },
  qlservice: { title: 'QL Service Manual', find: /ql service manual/i },
  at: { title: 'IBM PC AT Technical Reference', find: /ibm pc at.*technical reference/i },
  dosguide: { title: "MS-DOS System Programmer's Guide", find: /ms-dos system programmer/i },
  pccfg: { title: 'dos/86box.cfg, in the kit', find: null },
  pcchips: { title: 'at_chips.py, in the kit', find: null },
  pcfuji: { title: 'README of the PC kit', find: null },
  ti99morley: { title: 'Fundamentals of TI-99/4A Assembly Language', find: /fundamentals of ti-99.*assembly/i },
  ti99begin: { title: 'Beginning Assembly Language for the TI Home Computer', find: /beginning assembly language.*ti home/i },
  ti99hw: { title: 'Hardware Manual for the TI-99/4A', find: /hardware manual.*ti-99/i },
  ti99intern: { title: 'TI-99/4A Intern', find: /ti-99.*intern/i },
  ti99secrets: { title: 'The Innermost Secrets of the TI-99/4A', find: /innermost secrets.*ti-99/i },
  ti99mame: { title: "MAME's datamux.cpp", find: null },
  spectranet: { title: "Fuse's spectranet.c, in the kit", find: null },
};
const at = (book, page = null, pdf = page) => ({ book, page, pdf });

// ports (Z80): [name, what is there, title, source, does a port number (IN A,(n)) belong to it]; restarts (Z80): what RST calls, by address; traps (68000, PC): what TRAP and INT call, by name, with another book than restartBook as the last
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
  'atari-st': {
    overview: [
      ['CPU', '68000 at 8 MHz. The picture is read between its accesses: it does not slow the CPU', at('sthardware', '4-5', '6-7')],
      ['Picture', '320 x 200 points in 16 colours, 640 x 200 in 4, of a palette of 512; or 640 x 400 in black and white. 32000 bytes, planes word by word', at('sthardware', '7-8', '9-10')],
      ['Moving objects', 'none in the hardware. Line-A draws a sprite of 16 x 16 points', at('lexikon', '203', '204')],
      ['Sound', 'YM-2149: 3 channels, noise, one envelope', at('sthardware', '10', '12')],
      ['Joysticks', 'the keyboard processor reads them and sends their state through the ACIA at $FFFC00', at('sthardware', '12-14', '14-16')],
      ['Interrupts', 'level 2 horizontal blank, 4 vertical blank, 6 the MFP: 200 Hz timer, keyboard and MIDI, serial line', at('lexikon', '86-88', '87-89')],
      ['User mode', 'the first 2 KB and the chips are only for supervisor mode, else a bus error: GEMDOS Super() or XBIOS Supexec()', at('sthardware', '25', '27')],
      ['Programs', 'lie behind a basepage of 256 bytes: text, data, BSS. The place changes with what is loaded before', at('gemdos', null, 9)],
    ],
    areas: [
      [0x000000, 0x000007, 'Reset', 'a copy of the first ROM words: stack and start', at('sthardware', '25-26', '27-28'), 'rom'],
      [0x000008, 0x0003FF, 'Vectors', 'exceptions; TRAPs from $0080, the MFP from $0100', at('concise', '2.7', '59'), 'system'],
      [0x000400, 0x0007FF, 'System variables', 'of TOS: $0462 counts the vertical blanks, $04BA the 200 Hz timer', at('concise', '2.6-2.7', '58-59'), 'system'],
      [0x000800, 0x0F7FFF, 'RAM', "TOS's own memory first, then the programs", at('sthardware', '26', '28')],
      [0x0F8000, 0x0FFFFF, 'Screen', 'with 1 MB: the last 32 KB of the RAM. XBIOS Physbase() and $FF8201 say where it is', at('sthardware', '7', '9')],
      [0x100000, 0x3FFFFF, 'More RAM', 'up to 4 MB; without it a bus error', at('concise', '2.6', '58')],
      [0xFA0000, 0xFBFFFF, 'Cartridge', '128 KB of ROM', at('sthardware', '24', '26'), 'rom'],
      [0xFC0000, 0xFEFFFF, 'System ROM', '192 KB: TOS, or EmuTOS', at('sthardware', '26', '28'), 'rom'],
      [0xFF8000, 0xFF81FF, 'Memory controller', 'size of the RAM: not for programs', at('sthardware', '27', '29'), 'io'],
      [0xFF8200, 0xFF82FF, 'Video', '$FF8201/03 screen address, $FF8240 the 16 colours, $FF8260 resolution', at('sthardware', '27-28', '29-30'), 'io'],
      [0xFF8600, 0xFF87FF, 'Disks', 'DMA chip and floppy controller', at('sthardware', '28-29', '30-31'), 'io'],
      [0xFF8800, 0xFF89FF, 'Sound', 'YM-2149: register number to $FF8800, value to $FF8802; its port A also selects the drives', at('sthardware', '29', '31'), 'io'],
      [0xFF8A00, 0xFF8BFF, 'Blitter', 'copies blocks; not in every ST', at('blitter'), 'io'],
      [0xFFFA00, 0xFFFBFF, 'MFP 68901', 'interrupts, 4 timers, serial line', at('sthardware', '29-30', '31-32'), 'io'],
      [0xFFFC00, 0xFFFDFF, 'ACIAs', '$FFFC00 keyboard, mouse and joysticks, $FFFC04 MIDI', at('sthardware', '30', '32'), 'io'],
    ],
    traps: {
      'TRAP #1': ['GEMDOS: files, memory, programs. The number of the function is the last word on the stack', '87', '88'],
      'TRAP #2': ['GEM: AES when D0 is 200, VDI when it is 115', '87', '88'],
      'TRAP #13': ['BIOS: characters, disk sectors. The number of the function is the last word on the stack', '87', '88'],
      'TRAP #14': ['XBIOS: screen, colours, sound, serial line. The number of the function is the last word on the stack', '87-88', '88-89'],
      'LINE-A': ["line-A: fast graphics of the system, the opcode's last digit is the function", '86', '87'],
    },
    restartBook: 'lexikon',
  },
  amiga: {
    overview: [
      ['CPU', '68000 at 7.16 MHz (NTSC), 7.09 MHz (PAL). Only in chip RAM the chips can stop it: many colours, the blitter, the copper', at('amiga', '2, 4', '20, 22')],
      ['Picture', '320 x 200 points in 32 colours, 640 x 200 in 16, of 4096; twice the lines interlaced; 56 lines more with PAL. Planes, each at its own address', at('amiga', '3', '21')],
      ['Copper', 'a small processor beside the 68000: waits for a line of the picture, then writes registers of the chips', at('amiga', '7-8', '25-26')],
      ['Moving objects', '8 sprites, 16 points wide, as high as you like, 3 colours, two together 15; the blitter draws larger ones', at('amiga', '3-4', '21-22')],
      ['Sound', '4 channels play samples from chip RAM: 0 and 3 left, 1 and 2 right', at('amiga', '4', '22')],
      ['Joysticks', 'JOY0DAT $DFF00A and JOY1DAT $DFF00C; fire: bits 6 and 7 of $BFE001, 0 = pressed', at('amiga', '219-220', '237-238')],
      ['Interrupts', 'level 2 keyboard and timers (CIA A), 3 vertical blank, copper, blitter, 4 sound, 6 CIA B. INTENA $DFF09A: bit 15 says set or clear', at('amiga', '208-210', '226-228')],
      ['System', "exec's base is at $0004. A library's functions lie below its base: JSR -n(A6)", at('amigakit')],
      ['Programs', 'come in pieces (hunks), each where there was room: code, data and BSS can lie apart', at('amigakit')],
    ],
    areas: [
      [0x000000, 0x0003FF, 'Vectors', "exceptions and interrupts; $0004 is exec's base", at('amigakit'), 'system'],
      [0x000400, 0x07FFFF, 'Chip RAM', 'the only memory the chips can read: pictures, sprites, samples, copper lists', at('amiga', 'D-2, 4', '286, 22')],
      [0x200000, 0x9FFFFF, 'Fast RAM', 'only with an expansion: the CPU alone, at full speed', at('amiga', 'D-2, 2', '286, 20')],
      [0xBFD000, 0xBFDFFF, 'CIA B', 'disk drive, serial lines, timers; only the even addresses', at('amiga', 'D-2', '286'), 'io'],
      [0xBFE000, 0xBFEFFF, 'CIA A', 'fire buttons, keyboard, printer port, timers; only the odd addresses, from $BFE001', at('amiga', 'D-2', '286'), 'io'],
      [0xC00000, 0xC7FFFF, 'Slow RAM', "512 KB of the kit's A500: the chips cannot read it, but it is as slow as chip RAM", at('amigaram')],
      [0xDFF000, 0xDFF03F, 'Chips: read, disk', '$002-$01E are for reading: state, beam, joysticks, interrupts; $020-$036 disk, serial line, pots', at('amiga', null, '266-274'), 'io'],
      [0xDFF040, 0xDFF07F, 'Blitter', 'copies and combines up to 3 sources, draws lines, fills', at('amiga', null, '266-274'), 'io'],
      [0xDFF080, 0xDFF08D, 'Copper', 'addresses of its two lists; COPJMP1 $DFF088 starts the first', at('amiga', null, '266-274'), 'io'],
      [0xDFF08E, 0xDFF095, 'Window', 'which part of the screen shows the picture', at('amiga', null, '266-274'), 'io'],
      [0xDFF096, 0xDFF09F, 'Control', 'DMACON, collisions, INTENA, INTREQ, ADKCON', at('amiga', null, '266-274'), 'io'],
      [0xDFF0A0, 0xDFF0DF, 'Sound', '4 channels of 16 bytes: address, length, period, volume', at('amiga', null, '266-274'), 'io'],
      [0xDFF0E0, 0xDFF11F, 'Bit planes', 'addresses of the 6 planes, BPLCON0-2, modulos for scrolling', at('amiga', null, '266-274'), 'io'],
      [0xDFF120, 0xDFF17F, 'Sprites', 'addresses, then position and picture of the 8', at('amiga', null, '266-274'), 'io'],
      [0xDFF180, 0xDFF1BF, 'Colours', 'COLOR00 to COLOR31, 4 bits each of red, green, blue', at('amiga', null, '266-274'), 'io'],
      [0xE80000, 0xEFFFFF, 'Expansion', 'cards say here what they are', at('amiga', 'D-2', '286'), 'io'],
      [0xF80000, 0xFFFFFF, 'System ROM', 'Kickstart, or AROS', at('amiga', 'D-2', '286'), 'rom'],
    ],
  },
  ql: {
    overview: [
      ['CPU', '68008 at 7.5 MHz: a 68000 with 8 data lines, so every word takes two accesses. The ZX8301 goes first at the inner 128 KB: code there is slower', at('qlservice', null, '12-13')],
      ['Picture', '512 points a line in 4 colours, or 256 in 8, which can flash; 32 KB from $20000', at('qlguide', '57-58', '63-64')],
      ['Moving objects', 'none in the hardware: the program draws them', at('qlguide', '57-58', '63-64')],
      ['Sound', 'a loudspeaker, played by the second processor (8049): MT.IPCOM', at('qlguide', '58-59', '64-65')],
      ['Joysticks', 'they are keys of the keyboard; more than one key at a time: MT.IPCOM', at('qlguide', '59', '65')],
      ['Interrupts', 'level 2, with every picture: the system shares the time between the jobs', at('qlservice', null, '13')],
      ['Calls', 'the number goes to D0, values to D1-D3 and A0-A3; D0 comes back as the error, 0 = none. Test it with TST.L D0: the flags may be wrong', at('qlguide', '11', '13')],
      ['Programs', 'are jobs, each where there was room: code that works at any address', at('qlguide', '10', '12')],
    ],
    areas: [
      [0x00000, 0x0BFFF, 'System ROM', 'QDOS and SuperBASIC (Minerva in the kit)', at('qlguide', '56', '62'), 'rom'],
      [0x0C000, 0x0FFFF, 'ROM port', 'a cartridge of 16 KB', at('qlguide', '56', '62'), 'rom'],
      [0x10000, 0x1FFFF, 'Chips', '$18000 clock, $18020-$18023 microdrives, serial line, interrupts, $18063 picture mode. Better through the system', at('qlguide', '57-58', '63-64'), 'io'],
      [0x20000, 0x27FFF, 'Screen', '128 bytes a line: a byte of green, a byte of red', at('qlguide', '56, 58', '62, 64')],
      [0x28000, 0x2FFFF, 'System', "QDOS's variables, tables and stack; then the common heap grows up. MT.INF says where the variables are", at('qlguide', '7-8', '9-10'), 'system'],
      [0x30000, 0x3FFFF, 'RAM', 'heap, buffers of files, SuperBASIC; programs lie at the top of the RAM', at('qlguide', '7-10', '9-12')],
      [0x40000, 0xBFFFF, 'More RAM', 'up to 512 KB with an expansion, at full speed', at('qlguide', '56', '62')],
      [0xC0000, 0xDFFFF, 'Cards or RAM', "8 slots of 16 KB; in the kit's emulator RAM too", at('qlguide', '56', '62')],
      [0xE0000, 0xFFFFF, 'More ROM', 'of cards', at('qlguide', '56', '62'), 'rom'],
    ],
    traps: {
      'TRAP #0': ['supervisor mode: no other job runs until it ends', '13', '16'],
      'TRAP #1': ['manager: jobs, memory, clock, sound, picture mode. D0 = number', '11', '13'],
      'TRAP #2': ['opens and closes channels, formats, deletes. D0 = number', '11', '13'],
      'TRAP #3': ['input and output on a channel: A0 = channel, D3 = how long to wait. D0 = number', '11', '13'],
      'TRAP #4': ["for SuperBASIC's own routines: addresses count from A6", '11', '13'],
    },
    restartBook: 'qlguide',
  },
  pc: {
    callName: 'Interrupts',
    overview: [
      ['CPU', "80286, in the kit's AT at 8 MHz. The kit's programs use what the 8086 has: they run on every PC", at('pccfg')],
      ['Addresses', 'segment x 16 + offset, 20 bits: $B800:$0010 is $B8010. A segment is 64 KB. CS code, DS data, SS stack, ES for the strings\' target', at('at', '1-4 to 1-5', '20-21')],
      ['Picture', 'CGA: text 80 x 25 or 40 x 25 in 16 colours, 320 x 200 points in 4, 640 x 200 in 2. INT 10h sets the mode', at('at', '5-143', '315')],
      ['Moving objects', 'none in the hardware: the program draws them', at('pcchips')],
      ['Sound', 'the speaker: timer 2 makes the tone (port $42, 1.19 MHz divided by its value), bits 0 and 1 of port $61 let it through', at('at', '1-22, 9-13', '38, 439')],
      ['Keyboard', 'INT 9 for every key pressed or let go, its scan code at port $60; INT 16h gives characters', at('at', '5-129', '301')],
      ['Joysticks', "port $201, on a card the kit's AT does not have: games use keys", at('at', '1-38, 9-14', '54, 440')],
      ['Interrupts', '16 levels from two 8259: 0 timer, 1 keyboard, 3 and 4 serial, 6 floppy, 7 printer. A routine ends with $20 to port $20 (levels 8-15: also to $A0), then IRET', at('at', '1-13, 5-6', '29, 178')],
      ['Programs', 'an EXE lies behind its prefix (PSP) of 256 bytes; DS and ES point to the prefix at the start. The command line is at $81 in it, its length at $80', at('dosguide', '4-21 to 4-25', '179-183')],
      ['Time', 'count timer ticks (18.2 a second, at $046C), not loops: every PC has another speed', at('at', '9-14, 5-176', '440, 348')],
    ],
    areas: [
      [0x00000, 0x003FF, 'Vectors', 'interrupt n has its address at n x 4: offset, then segment', at('at', '5-5', '177'), 'system'],
      [0x00400, 0x004FF, 'BIOS variables', '$0417 Shift, Ctrl, Alt; $041A keyboard buffer; $0449 picture mode; $046C timer ticks', at('at', '5-30', '202'), 'system'],
      [0x00500, 0x005FF, 'DOS and BASIC', 'a few variables of theirs', at('at', '5-9', '181'), 'system'],
      [0x00600, 0x9FFFF, 'RAM', "DOS first, then the drivers, then the programs, up to 640 KB", at('at', '1-8', '24')],
      [0xA0000, 0xAFFFF, 'Picture', "kept for display cards; none here in the kit's AT", at('at', '1-8', '24'), 'io'],
      [0xB0000, 0xB7FFF, 'Monochrome picture', "the text of a monochrome card; the kit's AT has none", at('at', '9-14', '440'), 'io'],
      [0xB8000, 0xBFFFF, 'CGA picture', 'text: a byte for the character, a byte for the colours; graphics: the even lines, from $BA000 the odd ones', at('at', '9-14, 5-153', '440, 325')],
      [0xC0000, 0xDFFFF, 'ROM of cards', 'begins with $55 $AA; the BIOS calls it when the PC starts', at('at', '1-8, 5-12', '24, 184'), 'rom'],
      [0xE0000, 0xEFFFF, 'ROM', 'two free sockets on the board', at('at', '5-3', '175'), 'rom'],
      [0xF0000, 0xFFFFF, 'BIOS', 'call it by its interrupts, the addresses change', at('at', '1-8, 5-10', '24, 182'), 'rom'],
    ],
    ports: [
      ['$00-$0F', 'DMA', 'floppy: channel 2; pages at $80-$8F. $C0-$DF: the second chip', at('at', '1-37', '53')],
      ['$20-$21', 'Interrupts', '$20 to port $20: done; $21 the mask, 1 = off. $A0-$A1: levels 8-15', at('at', '1-37, 9-14', '53, 440')],
      ['$40-$43', 'Timers', '0 the clock, 1 the memory refresh (leave it), 2 the speaker, $43 mode', at('at', '1-22, 9-13', '38, 439')],
      ['$60, $64', 'Keyboard', 'scan code; $64 state and commands', at('at', '1-37, 1-49', '53, 65')],
      ['$61', 'Speaker', 'bit 0 lets timer 2 count, bit 1 lets it through to the speaker; keep the others', at('at', '1-22 to 1-23', '38-39')],
      ['$70-$71', 'Clock, CMOS', 'number, then value; bit 7 of $70 holds the NMI off', at('at', '1-37 to 1-39', '53-55')],
      ['$1F0-$1F8', 'Hard disk', '', at('at', '1-38', '54')],
      ['$201', 'Joysticks', '$200-$207', at('at', '1-38', '54')],
      ['$2F8-$2FF', 'COM2', '', at('at', '1-38', '54')],
      ['$378-$37F', 'Printer', '$278: a second one', at('at', '1-38', '54')],
      ['$3B0-$3BF', 'Monochrome', 'picture and printer', at('at', '1-38', '54')],
      ['$3D0-$3DF', 'CGA', '$3D4 number and $3D5 value of the 6845, $3D8 mode, $3D9 colours, $3DA state', at('at', '5-43 to 5-44, 5-148', '215-216, 320')],
      ['$3F0-$3F7', 'Floppy', '', at('at', '1-38', '54')],
      ['$3F8-$3FF', 'COM1', "in the kit's AT the FujiNet", at('pccfg')],
    ],
    traps: {
      'INT 0': ['division by 0, or too large a result', '5-5', '177'],
      'INT 8': ['timer, 18.2 times a second; calls INT 1Ch', '5-5, 5-7', '177, 179'],
      'INT 9': ['keyboard: a key was pressed or let go', '5-5', '177'],
      'INT 10h': ['picture. AH = 0 mode AL, 2 cursor to DH,DL, 6 scroll, 9 character AL in colour BL, $B colours, $E character as a terminal', '5-143', '315-316'],
      'INT 12h': ['AX = KB of RAM', '5-4', '176'],
      'INT 13h': ['disks', '5-5', '177'],
      'INT 14h': ['serial ports, DX = which. AH = 0 speed, 1 send AL, 2 receive, 3 state', '5-140', '312'],
      'INT 15h': ['joysticks, waiting, memory above 1 MB', '5-6 to 5-7', '178-179'],
      'INT 16h': ['keyboard. AH = 0 waits: AL character, AH scan code; 1: Z = none there; 2: Shift, Ctrl, Alt', '5-129', '301'],
      'INT 17h': ['printer', '5-5', '177'],
      'INT 1Ah': ['time. AH = 0: CX:DX = timer ticks', '5-4', '176'],
      'INT 1Bh': ['Ctrl-Break: for a routine of your own', '5-7', '179'],
      'INT 1Ch': ['every timer tick: for a routine of your own', '5-7', '179'],
      'INT 20h': ['ends a COM program', '4-22', '180', 'dosguide'],
      'INT 21h': ['DOS. AH = number: $4C ends the program with the code AL, $4A changes the size of its memory', '4-22, 4-24', '180, 182', 'dosguide'],
      'INT 23h': ['Ctrl-C; DOS puts its own back when a program ends', '4-22', '180', 'dosguide'],
      'INT 24h': ['an error of a device', '4-22', '180', 'dosguide'],
      'INT F5h': ['FujiNet, when FUJINET.SYS is loaded', null, null, 'pcfuji'],
    },
    restartBook: 'at',
  },
  'ti99-4a': {
    overview: [
      ['CPU', 'TMS9900, 16 bits, at 3 MHz. Its 16 registers are words in the memory, where WP points: LWPI gives a program its own, BLWP a subroutine', at('ti99hw', '3-1', '30')],
      ['Two speeds', "only the console's ROM and the 256 bytes at $8300 are fast. All the rest has 8 data lines: every access takes 4 clocks more. Registers belong at $8300", at('ti99hw', '3-3', '32')],
      ['Calls', 'there is no stack in the processor: BL puts the way back into R11, and the next BL overwrites it. C programs keep a stack of their own, in R10', at('ti99secrets', '8', '12')],
      ['Picture', "TMS9918A with 16 KB of its own, which the CPU reaches only byte by byte through $8800-$8C02. 32 x 24 characters, or bitmap, multicolour, text with 40 columns; 15 colours", at('ti99morley', '55-56', '66-67')],
      ['Moving objects', '32 sprites of one colour, no more than 4 in a line; the chip notes that two touch. The console\'s interrupt can move them', at('ti99secrets', '6', '10')],
      ['Sound', '3 tones and noise; the console plays a list with every picture', at('ti99begin', '127-128', '130-131')],
      ['Joysticks', "the ROM's key routine: 1 or 2 at $8374 says which, then $8376 is up and down, $8377 left and right, $8375 the key", at('ti99begin', '81', '84')],
      ['Interrupts', 'one with every picture, 60 or 50 a second, when LIMI 2 allows it: sprites, sound, QUIT key, screen timeout, then the routine whose address is at $83C4', at('ti99intern', '7', '8')],
      ['Pitfalls', "the interrupt changes the picture chip's address: LIMI 0 while you write there. MOV and MOVB read the destination first, so the chips have other addresses for reading and for writing", at('ti99hw', '4-4', '49')],
    ],
    areas: [
      [0x0000, 0x1FFF, 'Console ROM', "the GPL interpreter, the interrupt, the key routine, a part of TI BASIC; the vectors of the interrupts and of XOP come first", at('ti99intern', '7-9', '8-10'), 'rom'],
      [0x2000, 0x3FFF, '32K card, low part', "8 KB. In the kit's programs: their data from $2080, the stack down from $4000", at('ti99morley', '53', '64')],
      [0x4000, 0x5FFF, 'ROMs of the cards', "one card at a time, switched on by its first CRU bit: disk, RS232, TIPI", at('ti99morley', '53', '64'), 'rom'],
      [0x6000, 0x7FFF, 'Cartridge', '8 KB of ROM', at('ti99morley', '53', '64'), 'rom'],
      [0x8000, 0x82FF, 'RAM again', 'the 256 bytes of $8300, seen three times more', at('ti99mame')],
      [0x8300, 0x83FF, 'Small RAM', "fast. A program that needs the ROM's routines leaves them their places: $8374-$837D keys and state, $83C0-$83FF interrupt, sound, sprites and GPL's registers at $83E0", at('ti99morley', '53', '64')],
      [0x8400, 0x87FF, 'Sound', '$8400, only for writing: a read can hang the console', at('ti99hw', '4-2', '47'), 'io'],
      [0x8800, 0x8BFF, 'Picture: read', "$8800 a byte of its memory, $8802 its state", at('ti99morley', '54', '65'), 'io'],
      [0x8C00, 0x8FFF, 'Picture: write', '$8C00 a byte into its memory, $8C02 the address, low byte first, or a register', at('ti99morley', '54', '65'), 'io'],
      [0x9000, 0x97FF, 'Speech', '$9000 read, $9400 write; only with the speech synthesizer', at('ti99morley', '54', '65'), 'io'],
      [0x9800, 0x9BFF, 'GROMs: read', '$9800 a byte, $9802 the address. GROMs are ROMs that count on by themselves: TI BASIC, cartridges', at('ti99morley', '54-56', '65-67'), 'io'],
      [0x9C00, 0x9FFF, 'GROMs: write', '$9C02 the address, high byte first', at('ti99morley', '54', '65'), 'io'],
      [0xA000, 0xFFFF, '32K card, high part', "24 KB: the kit's programs from a disk or a TIPI lie here", at('ti99morley', '53', '64')],
    ],
    ports: [
      ['CRU bits 0-31', 'TMS9901', 'keyboard, joysticks, cassette: 3-10 read, 18-20 select the column of keys, 2 is the interrupt of the picture', at('ti99morley', '57', '68')],
      ['CRU bits 2048-4095', 'Cards', "128 bits for each card, the first one switches its ROM on. R12 holds the number x 2: >1100 for the disk, >1300 for the RS232", at('ti99morley', '58', '69')],
    ],
    traps: {
      'BL @>000E': ['the key routine: $8374 says which keys or joystick, $8375 is the key, $FF = none', '9', '10'],
      'BL @>0020': ['is CLEAR pressed (FCTN + 4)? EQ = 1: yes. It changes R12', '22', '23'],
      'XOP 1': ['its WP is >FFD8 and its PC >FFF8, in the 32K card: free for a program', '9', '10'],
      'XOP 2': ['its WP and its PC are >8300, in the small RAM', '9', '10'],
    },
    callName: 'Calls',
    restartBook: 'ti99intern',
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

/** What RST calls there, or TRAP ("TRAP #1"), in words of the machine, or ''. */
function restart(machine, addr) {
  const r = knows(machine) && (MACHINES[machine].restarts || MACHINES[machine].traps || {})[addr];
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
    calls: MACHINES[machine].callName || (MACHINES[machine].traps ? 'Traps' : 'Restarts'),
    restarts: Object.entries(MACHINES[machine].restarts || MACHINES[machine].traps || {}).map(([a, [text, page, pdf, book]]) => ({ name: MACHINES[machine].traps ? a : `RST $${Number(a).toString(16).toUpperCase().padStart(2, '0')}`, text, source: source(at(book || MACHINES[machine].restartBook, page, pdf)) })),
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
