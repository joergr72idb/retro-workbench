# Retro Workbench: features (2026-12-26)

What the VS Code extension does today, and what it does not do yet. Details in
[extension/README.md](../extension/README.md); the ideas behind it in [CONCEPT.md](../CONCEPT.md).

The kits do the work: compilers, emulators, screenshots, MCP servers. The workbench finds them,
reads each kit's `retrokit.json`, calls its `make` targets and shows the results. Every kit also
works on its own, without the workbench.

## Where it stands (2026-12-26, evening)

- **Public** since 2026-12-26, with [retro-getting-started](https://github.com/joergr72idb/retro-getting-started)
  as the way in. **Release `v0.1.29`** is the newest; `get-workbench.sh` takes it with plain `curl`.
- **Tested:** Linux and macOS (Apple Silicon) - the workbench and all ten kits (the TI-99/4A on macOS from its kit's `v1.3` on, 2027-01-02). Windows (WSL2) in part:
  install, Get kits and the setups of seven kits (on a Windows 11 Insider build); New project, Verify, Run and the web links still to do.
- **Kits:** all ten tagged (the newest tag of each is what Get kits clones); every setup script and both get scripts refuse to run as root. Atari XL `v1.2`
  (2026-12-27): its setup now asks for ffmpeg - on a fresh WSL it ended "ready" while `make check`
  said "NOT ready". ZX Spectrum `v1.4` (2026-12-27): a new project's make failed on macOS (`zcc` not found: make 3.81
  ignores the exported PATH); the template calls zcc by its full path.
  Atari XL `v1.3` (2026-12-27): `make run` refused to start next to the Amiga kit - its port check
  took the Amiga's serial FujiNet-PC (NetSIO off) for one on port 9997; it now reads the config
  a FujiNet-PC runs with and skips one without NetSIO. Amiga `v1.3` (2026-12-28): GCC is the default
  compiler on Linux too, and a new project no longer reads endless keys when built with GCC. CPC `v1.2`
  (2026-12-28): the emulator's SD card folder follows when the kit is moved, renamed or copied.
  `v1.3`: a project named like one of the kit's samples (`HELLO`) starts its own program.
- **Found by people using it:** the WSL test (ZIP downloads, setups run with `sudo`, the trust dialog nobody
  explained) led to warnings in the guide, the root check and a first-start paragraph; writing course material on
  top of the workbench found a test gap in the newest-tag code and the `devkits/` link bug fixed in `v0.1.1`.
- **Next:** the rest of the WSL test ([TEST-macos-windows.md](TEST-macos-windows.md)).

## The TI-99/4A, the tenth machine (2027-01-01, release 0.1.29)

- **Inspector, (?) page, explained instructions, Investigator, Freeze and Restore** with the kit
  [development-kit-ti99-4a-and-tipi](https://github.com/joergr72idb/development-kit-ti99-4a-and-tipi) `v1.0`, which **Get kits** offers now. In the emulator only; no real TI yet.
- **Chips:** the picture chip's registers, the sound chip and the ROM's own places; tested with known values (`RWB_INSPECT=chips_ti tools/itest.sh`).
- The help knows the TMS9900: all 65536 opcodes give the same name, length and operands as MAME's disassembler, the times are from TI's data manual of 1976, the
  memory map from five books. Test: 200 steps, also through the console's ROM, each one going where the explanation says (`RWB_INSPECT=help RWB_HELP=ti tools/itest.sh`).
- The Investigator found the test game's energy after three searches, disarmed the `MOV` that lowers it and brought it back; frozen in 0.05 s, restored in 0.1 s, also in an emulator
  started later (`RWB_INSPECT=investigate_ti` and `freeze_ti tools/itest.sh`). **Disarm** works in programs from a disk or a TIPI; a cartridge is ROM.
- The memory check reads the map of GNU ld (`ld-map`), with other limits for a cartridge and for a program from a disk. The kit describes its memory since `v1.1`, which
  needs the workbench 0.1.29 or newer.
- Still missing: its setup on macOS, and a test on a real TI.

## The Investigator (2026-12-29, release 0.1.11)

- For programs without a source, on the Atari XL first, as the Turbo Freezer XL did it on the real machine: find where a game
  keeps its lives, change them, find the instruction that takes them away, disarm it, and take everything back.
- Tested with a small game the test knows nothing about (`RWB_INSPECT=investigate tools/itest.sh`): the energy found after
  four searches of 0.2 s, the `DEC` that lowers it and the `LDA $D00C` that sees the collision disarmed and brought back.
- Tried with a real game too, Solder Bugs from its disk image: two searches, one place left, the right one. For disk images the Atari XL
  kit's `run`, `shot` and `mcp` now take an `.atr` as the program.
- **Freeze and Restore** (release 0.1.12): the whole machine under a name, and back in 0.1 s, also in an emulator started later, with the
  list of changes. Tested while running, at a breakpoint in the middle of a frame, with a disk image, and with a damaged file
  (`RWB_INSPECT=freeze tools/itest.sh`). Memory and registers are the same to the byte; the random numbers go on differently.
- **Chips and changed registers** (release 0.1.13), the idea from the Turbo Freezer XL's manual: the values a program has written into the
  Atari's chips, which cannot be read back, with their meaning; registers, flags and the program counter can be changed (Atari XL, Apple II, QL).
  Tested with a program that writes 48 registers: all 48 shown as written, a memory dump gives none of them right (`RWB_INSPECT=chips tools/itest.sh`).
- **Chips on the Amiga** (release 0.1.14): all the custom chips and the CIAs, the copper list as text, and who wrote each register last: the program's
  function, the system, or the copper, with the line of the picture. Tested with a program that writes 19 registers the system leaves alone: all as
  written, each with the function that wrote it; stops at a register written by the program and by the copper (`RWB_INSPECT=chips_amiga tools/itest.sh`).
  Registers, flags and Go here too: a changed register, written again by the same instruction, arrives in the chip.
- **Chips on the C64** (release 0.1.15): VIC-II, sprites, SID, processor port and CIAs, registers and Go here too, without a change to VICE. Tested with a program that writes 22
  values: all as written, among them a sprite's ninth bit, the raster interrupt's line and a timer's start value; **Who writes?** watches both halves of a
  pitch; a changed A arrives in the SID (`RWB_INSPECT=chips_c64 tools/itest.sh`).
- **The Investigator with Freeze and Restore on the C64** (release 0.1.17, kit `v1.11`), without a change to VICE: the same test game, there with two sprites. Energy found
  after four searches of 0.1 s, the `DEC` and the `LDA $D01E` disarmed and brought back; frozen in 0.03 s, restored in 0.1 s, also in a VICE started later. 40 steps after a
  restore, done twice, are the same to the cycle; the disk drive goes on working. It searches the RAM under the ROMs too, and has no **Disarm** in the ROM
  (`RWB_INSPECT=investigate_c64` and `freeze_c64 tools/itest.sh`).
- **Chips on the Atari ST** (release 0.1.18, kit `v1.10`), without a change to Hatari: picture and palette, YM2149, MFP; registers and Go here too. Tested with a program that writes 15
  values: all as written, among them a running timer's start value, which an ST does not give back. **Who writes?** works for a single register of the sound chip: it stops when the
  program selects it and when it writes it; a colour written again with a changed `D1` arrives in the palette (`RWB_INSPECT=chips_st tools/itest.sh`). For the ST; what an STE has more is not shown.
- **Chips on the Apple II, PC, QL and ZX Spectrum** (release 0.1.19, kits Apple II `v1.8`, PC `v1.11`, QL and ZX Spectrum `v1.12`), without a change to an emulator, so each shows what its emulator gives: the Apple's soft switches from the
  debugger console; the PC's ports through 86Box's GDB stub, only those whose reading changes nothing; the QL's from QDOS's system variables; the Spectrum's from a snapshot Fuse writes.
  Registers can be changed on the PC now. Tested with one program for all four (`RWB_INSPECT=chips_apple2`, `chips_pc`, `chips_ql`, `chips_zx`): known values, a value that changes, who
  writes it, a changed register. The Spectrum's registers cannot be changed: the kit's Fuse has no command for it.
- The CPC's chips have to wait: most of them cannot be read back, a snapshot file would hold them all, but CPCSyntaxError (up to `v0.32.0`) can only load one over its interface, not save one.
- **Updates by a click** (release 0.1.20): versions in the view, once a day a look at GitHub for newer ones, a kit goes to its newest tag, the workbench installs its new package after
  checking its checksum. Changed files and own commits are left alone; what a new version needs built again is read from the tags. Tested with real old kits (ZX Spectrum `v1.11` from
  GitHub, Amiga `v1.10`), a changed file, an own commit, a file in the way, a wrong checksum (`RWB_INSPECT=updates tools/itest.sh`). The build after an update was not run in the test.
- **Pictures big, Run on the cards, the Investigator from the view** (release 0.1.20): the pages' scripts were clicked through in Chrome, the button in VS Code on both machines.
- **Help in the inspector for the 6502 machines** (release 0.1.21: Atari XL, C64, Apple II): the (?) page with overview, memory map and instruction set, and an explanation for every
  instruction in the listing. Own short texts, each with book and page. The 151 opcodes of the 6502 and the 178 of the 65C02 were compared with cc65's disassembler, their cycles with
  atari800 and AppleWin: no difference; only for `INC` and `DEC` with `abs,X` Apple's manual says 6 cycles and the emulators 7, the page says so. In the running machines 60 steps each went
  where the explanation says (`RWB_INSPECT=help tools/itest.sh`).
- **The same help for the Z80** (release 0.1.22: Amstrad CPC, ZX Spectrum): also ports and restarts, and the CPC's times in microseconds. All opcodes with their prefixes (1780, 628 of them in Zilog's
  manual) were run in the CPU cores of both kits' emulators: sizes, T states, microseconds and memory writes are equal, the flags too, but for `BIT` and the block commands for ports (`INI`, `OTIR`, ...): there the emulators change more than the manual says, the help names only Z. Found on the way: the CPC emulator's
  listing swaps the two numbers of `LD (IX+d),n`; the explanation reads the bytes and has them right. Test: `RWB_INSPECT=help RWB_HELP=z80 tools/itest.sh`.
- **The same help for the 68000** (release 0.1.23: Atari ST, Amiga, QL): also traps, the program's place in the running machine (the Amiga's hunks each), and the times of the QL's 68008. All 65536 opcodes
  were compared: which ones there are and their sizes with GNU objdump, names and operands with the kits' own disassembler, the times of both chips with sQLux (no difference; multiply and divide are given as their
  longest time), flags with FS-UAE's opcode table. Test: `RWB_INSPECT=help RWB_HELP=68000 tools/itest.sh`.
- **The help for the PC** (release 0.1.24): overview, memory map with the program's place, ports, interrupts, and the instructions of the 8086 and 80286 as a list; no explanations in a listing: the kit had no disassembler then (it has one since `v1.12`).
  What an 8088 lacks is marked. Compared: names and opcodes with GNU objdump, what is new on the 286 with the kit's assembler, the flags with a running processor, the times with 86Box's source (they are 86Box's times:
  no book in the library has them; far calls, jumps and interrupts from its table for the 286). Test: `RWB_INSPECT=help RWB_HELP=pc tools/itest.sh`. All nine machines have the help now.
- **The Investigator on the ZX Spectrum and the CPC** (release 0.1.26, kits ZX Spectrum `v1.13`, CPC `v1.9`): search, change and disarm with rules for the Z80, checked for every opcode: as long as before, and no jump or
  stack instruction. A small game without a collision register: energy found after two searches, the instruction that lowers it and the one that reads the place disarmed and brought back.
  **Freeze and Restore** on the Spectrum: Fuse writes the snapshot already, for the way back the kit's own patch got one command (`load`), Fuse itself is unchanged; 300 steps after a restore, done three times,
  are the same, memory and registers; breakpoints stay. On the CPC the kit's bridge compares what it reads with the ROMs and says when one hides the RAM; no Freeze there, CPCSyntaxError cannot save a snapshot
  over its interface (`RWB_INSPECT=investigate_zx`, `freeze_zx` and `investigate_cpc tools/itest.sh`).
- **The Investigator with Freeze and Restore on the Apple II** (release 0.1.27, kit `v1.9`), without a change to FujiNet Go or AppleWin: AppleWin's own save state is in the library the kit links already.
  The same little game, energy found after two searches of 0.1 s, the `DEC` and the `LDA` that reads the place disarmed and brought back, with rules for the 65C02's own instructions, checked for every opcode.
  300 steps after a restore, done three times, are the same: registers, main and auxiliary memory, language card. AppleWin's file leaves out the FujiNet's card and the serial card, the kit adds them;
  frozen in the middle of loading a program and restored, it loads the rest and gets its data from the network (`RWB_INSPECT=investigate_apple2` and `freeze_apple2 tools/itest.sh`).
- **The Investigator on the last four machines** (release 0.1.27, kits Atari ST `v1.12`, Amiga `v1.12`, QL `v1.13`, PC `v1.12`), with Freeze and Restore on all of them but the PC: 86Box cannot save its state.
  Rules for the 68000 and the 8086, checked for every opcode: as long as before, no jump, no return, nothing on the stack. 221 unit tests. The high byte comes first on the 68000. Another little game that keeps its
  energy in a word: found after one or two searches of 1 MB, the instruction named, disarmed and brought back. Hatari and FS-UAE save their own state; for sQLux the kit's
  debugger does it, with the same 300,000 instructions after a restore. The PC kit got a disassembler, compared with GNU objdump
  (`RWB_INSPECT=investigate_st`, `_amiga`, `_ql`, `_pc`, `freeze_st`, `_amiga`, `_ql tools/itest.sh`).
- Not yet: holding a value, changing a chip's register, the CPC's chips, changing the ZX Spectrum's registers.

## Next line (2026-12-29, release 0.1.9)

- The inspector's **Next line** button goes from one C line to the next, on all nine machines (the Amiga needs its kit from `v1.9` on, with FS-UAE built again). Called
  functions run as a whole; a breakpoint in one of them stops there.
- It needs only a kit's "step over". The Spectrum and the PC have one now (`step` with `over`), and the Atari XL's is corrected: a branch
  that was taken made the Atari run away.
- The Atari XL kit's port check raised a false alarm now and then when the C64 kit started at the same moment: corrected.

**Fixed in 0.1.10:** a breakpoint on a C line was set once per function, at the line's first code. Where a compiler spreads a
line, it could miss the part that runs every time: GCC on the Atari ST prepares a line in front of the loop, and a `while` line
on the C64 stopped only on the way into the loop. Found while writing the course's unit 25.
- **An interrupt before the first instruction** (release 0.1.16): the step lands in the system and comes back to the same address, with nothing executed. Next line took that for
  a round of a loop and stayed on the line, on the QL about once in 200 presses with a busy PC (2 of 382); it goes on now, also with a breakpoint on that line. The QL kit has
  its share repaired too (`v1.11`, sQLux built again): a paused QL could move on.

## The exact C line (2026-12-29, release 0.1.8)

- After every stop the inspector shows the C line the machine stands in, with its text, on all nine machines. The code view
  has each C line above its instructions, and the line is marked in the source beside it.
- A breakpoint can be a C line: `main.c:24`. A line without code means the next one that has some; a line that the
  compiler built into several functions gets a breakpoint in each.
- Seven compilers tell their lines in seven ways; one small tool in every kit (`tools/clines.py`) makes one simple file of
  them at every build. **The program does not change by a byte**: compared on all nine machines with three programs.
- For projects made with the kits' new tags; older ones show the function, as before.
- Breakpoints on the Amiga came later the same day, with its kit `v1.9`; before that it is Pause.

## Test scripts (2026-12-29, release 0.1.7)

- `"tests"` in the project file: press keys, then look for text on the screen. The same test runs on every machine, whatever
  its boot takes and however wide its screen is. **Verify** runs them after the shot; a failed one is on the machine's
  card with its screen, and in the Problems view at the test's line. **Run the tests** does it without building.
- A new project comes with two tests for its first program. How to write them: [extension/README.md](../extension/README.md).

## New project with a server (2026-12-30, release 0.1.25)

- New project asks whether the program comes with a server: a **high score list**, a **chat**, or a **turn-based game for two**
  (three in a row). It writes a small server in Python (`server/`, nothing to install) and a program for it that is the
  same on all nine machines, and the project file starts and stops the server.
- Each server has a web page, so one emulator and a browser are enough to try the chat or the game.
- It answers only this computer until it is started with `--lan`. No passwords, no encryption: for your own network.
- For the Atari ST and the QL the project's **Run** and **Shot** now use the project's own commands: with the network they need a
  bridge or a driver beside the emulator. New in the project file for that: `run`, per machine.

## The network in new projects (2026-12-29, release 0.1.6)

- A program made with New project (or a kit's `make new`) can use the network with one line, `#include "rp_net.h"`, and
  the same calls on all nine machines: `rp_net_get` fetches a text from a web server, `rp_net_open`, `rp_net_send`,
  `rp_net_read` and `rp_net_close` are a TCP connection for your own protocol. Without that line programs are as small as before.
- Tested in all nine emulators with one program (`platform/test/net.c`): a text, a missing page, a cut-off answer, no
  server, 600 bytes, an echo. On real machines (2026-12-29): Atari XL and C64 with
  FujiNet, CPC with the M4 board, every run without an error; the other six only in the emulators. A real PC (ThinkPad 390E, DOS, serial FujiNet)
  was on the network with Quest of the Four on 2026-12-30.
- The CPC, Atari ST, ZX Spectrum and QL need one more download (the kits' READMEs; `make` says what is missing).

## Two fixes (2026-12-28, release 0.1.5)

- **Inspector:** a breakpoint added while the program runs is noticed when it is hit. Until 0.1.4 the machine
  stopped, but the inspector showed it only after Continue. Tried on all eight machines whose kits have breakpoints.
- **Report a problem:** a report made during a refresh no longer lacks a kit's versions.

## Names on all nine machines, and the way to the real one (2026-12-28, release 0.1.4)

- **Names on the Amiga, Atari ST, QL and PC** in the inspector: these machines load a program anywhere in
  memory. The inspector finds it in the system's own list (GEMDOS's current process, QDOS's jobs, DOS's
  memory blocks, AmigaDOS's segment lists), compares two pieces of its code with the program file, and
  only then uses the names. An older build in the emulator is noticed and said.
- **Send to the real machine:** builds and copies a disk image into a folder (a TNFS server's share, an SD
  card), or uploads to the CPC's M4 card and starts the program there.
- **Report a problem:** one zip with versions, `make check`, the kit's logs, the last shot and the last output, without
  personal names, folders and addresses. It opens for a look; nothing is sent.
- **Start program** in the inspector on the QL and CPC, which wait at their prompt after `make mcp`.
- **Watch** knows `int`: 4 bytes on the 68000 machines, 2 on the others.
- **Kits** (ST, QL `v1.5`; PC, CPC `v1.4`): new ST projects write a label file, new QL projects qld's map, new PC projects' maps have static
  names; the programs are unchanged. ST: a debugger answer on the running machine takes 0.04 s instead
  of 10 (Hatari dropped the end mark). PC: `find_program` finds a running program again.
- Tested on Linux in all nine emulators. The M4 upload follows the M4 author's
  [cpcxfer](https://github.com/M4Duke/cpcxfer) and ran against a test server; since 2026-12-29 also
  on a real CPC 6128 with an M4 card: sent, started, and replaced by a newer build while the old one was running.

## The inspector shows your program (2026-12-28, release 0.1.3)

- **Code view:** after every stop (Pause, Step, a breakpoint) the registers and the disassembled code
  around the program counter, with the program's own names (`ADC $0E43 ; score`), and the function it
  stands in; one click opens that function in the C source beside the inspector.
- **Watch list:** variables by name or address, 1 to 16 bytes, hex and decimal; read again at every
  stop or every second, changed values in colour, kept per machine.
- **Step over** and **Step out** where the kit has them. A breakpoint that is hit shows up by itself.
  Since `v0.1.5` also one that was added while the program runs, without another Continue.
  Names work in the memory and breakpoint fields too (`main`, `score+1`).
- **Fixed:** Continue (CPC, Amiga) and Registers (CPC) were greyed out although the servers have them.
- **Kits for it:** C64 and Apple II `v1.3` and Atari XL `v1.5` write a label file in new projects, so
  every C name is known. Atari XL: Step out on a breakpoint left only the first subroutine call.
  Atari ST `v1.4`: the program counter was missing in the registers.
- **New kit folders appear by themselves**, 5 to 10 seconds after a clone is finished; deleted ones go.
- Tested on Linux in all nine emulators (`RWB_INSPECT=1`, [extension/README.md](../extension/README.md)); macOS and WSL2
  not yet. Limits: [Not yet](#not-yet).

## The machine layer grew (2026-12-28)

- **Four new calls for `core/`**, the same on all nine machines: `rp_text` (text at a fixed place,
  nothing scrolls), `rp_clock` with `RP_HZ` (a clock), `rp_stick` and `rp_fire` (joystick). New
  projects have them; an existing project gets them by copying the kit's `retro_platform.h`,
  `platform.c` and `platform.h`.
- **Tested** in all nine emulators with [layer.c](../platform/test/layer.c): text in the four corners,
  five joystick moves, five seconds measured (5.0 to 5.2 s). On the Atari ST the joystick packets were
  given to the system's joystick vector by the test, as Hatari cannot be sent any. The PC's
  game port and the ZX Spectrum's Kempston port are untested (their stand-in keys work). Not yet
  on real machines.

## Colours, own characters and sound (2026-12-28)

- **Three more calls for `core/`**: `rp_colour` (six colours for `rp_text`), `rp_shape` (a character looks
  like your 8 x 8 picture) and `rp_tone` (a note or noise). Each machine shows the nearest it has; the limits are
  in `retro_platform.h`, e.g. no own characters on the Apple II and the PC, sound in short bursts on the
  Apple II and the ZX Spectrum. They come from the example game
  [Solder Bugs](https://github.com/joergr72idb/solder-bugs), which runs on all nine.
- **Letter keys:** `rp_key` gives letters as C writes them, `k == 'A'`. On the C64 that was never true before.
- **Changed for new projects:** black screens; the QL has 60 columns (was 80); the Amiga opens a screen of
  its own and needs Kickstart 2.0; both the Amiga's and the QL's text is faster. Existing projects stay as they are
  until you copy the kit's `retro_platform.h`, `platform.c`, `platform.h` and `Makefile` changes.
- **Tested** in all nine emulators with [show.c](../platform/test/show.c) and [layer.c](../platform/test/layer.c). On real
  hardware so far only the example game: on a C64 it works well; on a SECAM Atari steady picture, good sound,
  joystick and keys work well.

## New since the first list (88d6b92, earlier on 2026-12-22)

- **Get kits** and **Set up**: from nothing to ready kits inside VS Code.
- **Add a machine** to a project that has some already.
- **Port check before Verify**: `make ports` in six kits, and one dialog naming what holds a port.
- **Shot vs last good**: a kept screen per machine, every later shot compared with it.
- Screenshots of the main dialogs, and the new Prompt & Solder badge and banner; the shots panel
  picture shows the web links (the C64's FujiNet running, the Atari's not).
- Under every shot: emulator, compilers and the projects each kit is built on; a computer icon in
  the maker's colour in the view.
- **Web links**: the virtual FujiNet's web UI of a running machine, one click away in the default
  browser (no port to remember); the CPC gets its M4 SD card folder. Six kits declare them.
- **Pinned kits**: the last moving parts (cc65 in three kits, the ST's GCC and binutils) are
  fixed to the tested commits, so a setup next month builds the same tools as today.
- **Versions on this computer** under every card and machine, copied in one click for a bug
  report; a note when a tool from apt differs from the tested one.
- **Kit tags**: all nine kits are tagged `v1.0` (each checked: ready, shot OK; the tag's message
  lists the tool versions). Get kits clones the newest tag instead of the newest state.
  Quest of the Four and Retro Game Battle carry their four kits at `v1.0` too.
- **QL kit `v1.1`** (2026-12-23): a tag already showed its worth. The GitHub mirror the QL kit built
  vasm from was emptied (vasm's author no longer offers the source for public download), so a fresh
  setup at `v1.0` failed. `v1.1` makes ROM images with GNU as from apt (`binutils-m68k-linux-gnu`,
  tested 2.46): same ROM, byte for byte; a fresh setup took 47 s. Get kits takes `v1.1` by itself.
- **ZX Spectrum kit `v1.1`** (2026-12-24): on the WSL computer the Spectranet libraries did not
  build, because their Makefile calls z88dk's assembler by its old name `z80asm` (missing there; on
  Debian `/usr/bin/z80asm` is even a different assembler). The setup now passes `z88dk-z80asm`; a
  fresh setup took 21 min, same libraries, same shot.
- **`tools/get-kits.sh`** for a computer without the workbench (e.g. WSL): clones all kits at their
  newest tag, updates existing clones without local changes. ZIP downloads from GitHub have no tags
  and no updates: use the script or `git clone` instead.
- **`retro-getting-started`** (new repository): the way in for newcomers - a
  welcome page ("the crazy retro computing world"), the nine machines, the words you meet, and a
  step-by-step guide. It holds `get-kits.sh` (`KITS="c64 cpc"` now takes the short machine names)
  and **`get-workbench.sh`**: Microsoft's portable VS Code into `~/retro/vscode` (checksum checked,
  own settings, telemetry off, no sudo, an existing VS Code untouched), the workbench from the
  newest GitHub release with `curl` (checked against its `SHA256SUMS`; `gh` was only needed while the
  repository was private, and that path is gone since 2026-12-26), a `start-workbench.sh`, and VS Code started on
  `~/retro/my-first-project`. On Ubuntu 24.04 and newer it prints two sudo lines once (an
  AppArmor profile, so VS Code keeps its sandbox); `NO_SANDBOX=1` without. On WSL it uses the
  Windows VS Code. The guide explains the two ways to use the kits (each stand-alone, or all in
  one retro folder with its own VS Code: delete the folder and everything is gone) and the disk
  space of a full install: about 15 GB for all nine kits plus VS Code.
- **First workbench release `v0.1.0`** with the `.vsix` and `SHA256SUMS` (made again on
  2026-12-26 with the macOS fix for New project: sha256 `30db7147...`, the test sheet has it).
- **The guide's first start** (2026-12-26): step 7 now says what a first-time VS Code user meets - the
  "Do you trust the authors" question, the robot head in the column of icons on the left, what the
  Retro Workbench view shows and which button helps when no kit is listed. A WSL tester asked where to click.
- **Release `v0.1.29`** (2027-01-01): **the TI-99/4A is the tenth machine**, in Get kits, New project, the inspector with its (?) page, the Investigator, Freeze and Restore, and the Chips panel (kit `v1.0`, Linux only, in the emulator). The memory check reads the map of GNU ld. The tests run on a screen of their own, without windows on the desktop (Linux). No change in the other nine kits. 227 unit tests.
- **Release `v0.1.28`** (2026-12-31): **New project works again.** From 0.1.25 to 0.1.27 it stopped with "starters is not defined" after the machines were chosen: a missing `require`; the tests had called the function below the command. A unit test now checks that every name in `src/` is declared. New: [the handbook](HANDBOOK.md), task by task; its programs and settings are taken from the page and run in VS Code (`TOUR_ONLY=handbook tools/tour.sh OUT_DIR`; `TOUR_ONLY=server` for New project with a server). No kit change. 222 unit tests, the VS Code round with the package.
- **Release `v0.1.27`** (2026-12-31): the Investigator on the Apple II (kit `v1.9`), Atari ST (`v1.12`), Amiga (`v1.12`), QL (`v1.13`) and PC (`v1.12`): on all nine machines now, Freeze and Restore on all but the CPC and the PC. 221 unit tests.
- **Release `v0.1.26`** (2026-12-30): the Investigator on the ZX Spectrum (with Freeze and Restore, kit `v1.13`) and the CPC (kit `v1.9`). 215 unit tests.
- **Release `v0.1.25`** (2026-12-30): New project with a server (high score list, chat, turn-based game); `run` in the project file. Atari ST kit `v1.11`: a shot or test that presses keys works again. 212 unit tests.
- **Release `v0.1.24`** (2026-12-30): the (?) page on the PC, with ports, interrupts and the program's place: all nine machines have it. No kit changed. 204 unit tests.
- **Release `v0.1.23`** (2026-12-30): the (?) page and explained instructions on the Atari ST, Amiga and QL, with traps and the program's place. No kit changed. 202 unit tests.
- **Release `v0.1.22`** (2026-12-30): the (?) page and explained instructions on the Amstrad CPC and the ZX Spectrum, with ports and restarts. No kit changed. 197 unit tests.
- **Release `v0.1.21`** (2026-12-30): the (?) page and explained instructions on the Atari XL, C64 and Apple II. No kit changed. 194 unit tests.
- **Release `v0.1.20`** (2026-12-30): versions and updates by a click, big pictures, the Investigator from the view. No kit changed. 191 unit tests.
- **Release `v0.1.19`** (2026-12-30): Chips panel on the Apple II, PC, QL and ZX Spectrum, changed registers on the PC. 181 unit tests.
- **Release `v0.1.18`** (2026-12-30): Chips panel, changed registers and Go here on the Atari ST, kit `v1.10`. 180 unit tests.
- **Release `v0.1.17`** (2026-12-30): the Investigator with Freeze and Restore on the C64, kit `v1.11`. 180 unit tests.
- **Release `v0.1.16`** (2026-12-30): Next line goes on after an interrupt; the QL kit `v1.11` keeps a paused QL still. 179 unit tests.
- **Release `v0.1.15`** (2026-12-30): Chips panel, changed registers and Go here on the C64. 177 unit tests.
- **Release `v0.1.14`** (2026-12-30): Chips panel with who wrote what, changed registers and Go here on the Amiga. 177 unit tests.
- **Release `v0.1.13`** (2026-12-29): Chips panel (Atari XL), changed registers and Go here (Atari XL, Apple II, QL). 175 unit tests.
- **Release `v0.1.12`** (2026-12-29): Freeze and Restore in the Investigator (Atari XL). 173 unit tests.
- **Release `v0.1.11`** (2026-12-29): the Investigator (Atari XL): find, change and disarm in a program without a source. 171 unit tests.
- **Release `v0.1.10`** (2026-12-29): a breakpoint on a C line stops at every piece of the line's code. 163 unit tests.
- **Release `v0.1.9`** (2026-12-29): Next line in the inspector. 162 unit tests; tested line by line in eight emulators.
- **Release `v0.1.8`** (2026-12-29): the exact C line in the inspector, with the nine kits' new tags. 154 unit tests; the inspector's
  test on all nine emulators stops at a C line and compares its text.
- **Release `v0.1.7`** (2026-12-29): test scripts in the project file, run by Verify. 149 unit tests; the full VS Code
  test ran on the installed package (Linux). The test sheet has the sha256.
- **Release `v0.1.6`** (2026-12-29): with the nine kits' new tags, new projects have the network (`rp_net.h`). 143 unit
  tests; the full VS Code test ran on the installed package (Linux). The test sheet has the sha256.
- **Release `v0.1.5`** (2026-12-28): the inspector notices a breakpoint added while the program runs; reports keep the
  kits' versions. 142 unit tests; the full VS Code test and the inspector test in all nine emulators ran on the
  installed package (Linux). The test sheet has the sha256.
- **Release `v0.1.4`** (2026-12-28): names on all nine machines in the inspector, Send to the real machine,
  Start program, Report a problem. 142 unit tests; the full VS Code test ran on the installed package
  (Linux). The test sheet has the sha256.
- **Release `v0.1.3`** (2026-12-28): the inspector's code view and watch list, new kit folders noticed,
  the machine layer's new calls in New project, the size overview for all machines, the project
  server (start, stop, log). 131 unit tests; the full VS Code test ran on the installed package
  (Linux). The test sheet has the sha256.
- **Release `v0.1.2`** (2026-12-27): kit folders with quotes, shell characters or spaces are refused.
  A shell line pasted into the Kit Folders setting had made folders like `my-first-project"exec "/...`;
  Get kits cloned into them and every setup failed (cc65 writes the path into its assembler files).
  Such settings are left out with a warning, Get kits refuses them, Set up skips a kit in one.
  116 unit tests. sha256 `025f5822...`.
- **Release `v0.1.1`** (2026-12-26): kits linked into a project's `devkits/` (`ln -s`) are found
  too; before, only real folders counted, though `make` found the links. 115 unit tests, the
  integration test on the installed package 25/25. sha256 `2618566e...`.
- **Public since 2026-12-26**, together with retro-getting-started (and linked from the profile
  page under "Start here"); `get-workbench.sh` and `get-kits.sh` tested with plain `curl` from
  the public repositories, no `gh` needed. Prepared for it: a "Made with AI" note and a current
  README, GPL-3 at the top level (retro-getting-started: MIT like the kits), no names of private
  projects in the docs.
- **Plain machine icons:** the makers' logos in the Machines view (trademarks) are replaced by a
  small computer in the maker's colour; the docs pictures are retaken.
- **Get Started after a command-line install:** the workbench now also activates when VS Code
  starts, so its Get Started page opens on the first start even after `code --install-extension`.
  The kits are still only checked at once in a project or kit folder; elsewhere when the view is
  opened or a command is used.
- **Tested on macOS** (2026-12-26, Apple Silicon, macOS 27): **all nine kits** now have a
  `tools/setup-macos.sh` (Homebrew) - the Atari ST, PC, QL, ZX Spectrum and Amiga joined the
  first four - each set up and checked with `make` and `make shot` on the Mac. The workbench's
  unit tests and its integration test (24/24) ran there too; they found one bug (New project
  wrote a wrong program path where `/var` and `/tmp` are links), fixed in the release.
  `get-workbench.sh` set up the portable VS Code on the Mac. The Amiga kit builds GCC 6.5 from
  amiga-gcc on macOS (vbcc has no macOS build), and since `v1.3` (2026-12-28) on Linux too.
- **New kit tags** for the macOS setups, each checked on Linux again (ready, shot OK): Amiga, ST
  and PC `v1.1`, QL and ZX Spectrum `v1.2`. Get kits and `get-kits.sh` take them by themselves.
- **Kit setups on Windows (WSL2)** ran through for six kits (Atari ST, Amiga, Apple II, C64, CPC,
  ZX Spectrum; logs without errors); the workbench itself: see below. Learned there:
  the guide now warns against ZIP downloads (no version, no updates, a second copy from
  `get-kits.sh`) and against running a setup with `sudo` (files owned by root), with the fix for
  each.
- **Root check:** the setup scripts of all nine kits, `get-kits.sh` and `get-workbench.sh` stop
  at once when they run as root or with `sudo` (seen in the WSL test: a shell as root), with a
  message saying why; `RETRO_ALLOW_ROOT=1` for a container that only has root. The guide tells
  WSL users to check their prompt (`$`, not `#`). New tags for it in every kit (tools unchanged,
  `make check` ready): Atari XL, C64, Apple II and CPC `v1.1`, Amiga, ST and PC `v1.2`, QL and
  ZX Spectrum `v1.3`.
- **The workbench on Windows (WSL2), first part tested** (2026-12-26): without VS Code,
  `get-workbench.sh` only prints the `winget` line and stops; with VS Code on Windows (and its WSL
  extension) it installs the workbench on the Ubuntu side and opens a **WSL: Ubuntu** window with
  the workbench. Get kits cloned C64 and CPC at `v1.1` and the ZX Spectrum at `v1.3`; the CPC
  setup finished in the workbench's terminal. Noticed: kits cloned again from outside showed up
  only after **Refresh** - since 2026-12-28 the view notices new and deleted kit folders itself.
- **ZX Spectrum `shot.txt`** now reads z88dk's 64-column console font too, so the hello sample's
  text screen is no longer `#####` (since `v1.2`).
- The C64 kit's `hello.c` clears the screen first, so its shot no longer depends on VICE's boot
  lines (Quest and RGB have the updated kit).

## From zero to ten machines

1. Install the package and open an empty folder; the Get Started page opens.
2. **Get kits**: tick the machines, the kits are cloned next to the folder.
3. **Set up**: the kits' setup scripts run in a terminal (minutes to an hour; an apt line for
   your own terminal if a system package is missing).
4. **New project**: a name and the machines; every kit writes its hello program around one
   shared `core/main.c`.
5. **Verify all target machines**: built and shot, every screen side by side.
6. **Keep all last shots as good**; from now on every Verify says which screens changed.
7. Later: **Add a machine** when another kit joins.

## Machines

Ten kits, one per machine:

| Machine | Compiler | Network |
|---|---|---|
| Atari 400/800/XL/XE | cc65 | FujiNet |
| Commodore 64 | cc65 | FujiNet |
| Apple II | cc65 | FujiNet |
| Amstrad/Schneider CPC | SDCC, RASM | M4 board |
| ZX Spectrum | z88dk | Spectranet |
| Atari ST | GCC 13 (m68k) | STinG |
| Sinclair QL | C68, GNU as | FujiNet, emulator only (fujinet-ql, unofficial) |
| IBM PC/AT | Open Watcom | FujiNet |
| Commodore Amiga | GCC 6.5 (amiga-gcc), vbcc optional | FujiNet (serial port) |
| TI-99/4A with 32K | GCC 14 (TMS9900), libti99ALL | TIPI |

A new machine joins with a new kit: the extension itself does not change.

## Kits

- **Found on their own:** next to the project folder, in its `devkits/` folder, or in the folders
  of the setting `retroWorkbench.kitFolders`. Links to kit folders count too (`ln -s` into
  `devkits/`; since release `v0.1.1`). The first kit for a machine wins; unused copies and
  broken `retrokit.json` files are listed under Problems.
- **Get kits:** pick the kits you want from the ten public ones; the workbench clones them from
  GitHub next to the project (or into a chosen folder, which it adds to the setting) and finds them.
  Also from the empty view, and from a target machine without a kit.
  Each kit comes at its newest version tag (`v1.0`: a tested set); a kit without tags at its
  newest state. A good clone prints nothing: no more "is not a commit" warning and detached HEAD
  explanation from git (fixed 2026-12-24).
- **Set up:** a kit's own setup script (it builds the kit's tools into its `opt/`, once), in a
  terminal you can watch; several kits one after another. The scripts never use sudo: a missing
  system package is printed as an apt line for your own terminal. When the terminal closes, the
  kits are checked again.
- **Ready or not:** every kit's `make check` runs at start; the Machines view shows ready, or not
  ready with a Set up button.
- **Maker colours:** each machine in the view with a small computer icon in its maker's colour
  (Atari, Commodore, Apple, Amstrad, Sinclair, IBM). Plain icons since 2026-12-24: the makers'
  logos are trademarks, so the public workbench shows none.
- **Pinned:** every kit builds fixed versions - tags or commits in its setup script, checksums
  for downloads without a version in the name. A setup next month builds what was tested today.
  Tools from apt or Homebrew (SDCC for the CPC, Hatari for the ST) cannot be pinned: `make check`
  names the tested version and prints a note when yours differs; the kit stays ready.
- **Versions on this computer:** each kit's `make versions` lists what it has really built (the
  kit's commit, every source checkout, downloads, apt tools). The workbench shows it under each
  machine and card, and copies it for a bug report.
- **Tagged:** each kit's `v1.0` is a tested set - checked with `make check` and a shot, its tag
  message lists every tool version (`git show v1.0`). `main` may move on; a newer set becomes
  `v1.1` only after the same check: raise a pin, set up, Verify, compare with the good shots.
  The kits get their own numbers from now on.
- **Open the kit's README** from a machine's menu.

## Projects

- **New project** (2026-12-22): pick a folder, a name and the machines. Each kit's own `make new`
  writes a hello program for its machine, all sharing one `core/main.c`; the workbench writes the
  project file. Projects away from the kits get the kit folders in their settings. Without the
  workbench: `make new DIR=../my-game` in each kit.

  ![New project: in this folder or in a new folder](images/workbench-new-project-where.png)
  ![New project: four machines ticked](images/workbench-new-project-machines.png)
  ![After New project: the machines in the view, core/main.c open](images/workbench-new-project-done.png)
- **Add a machine** to a project: pick kits it does not have yet (also the + on a kit under
  Other kits); each kit's `make new` writes its machine folder next to the others, files in
  `core/` stay as they are, and the machine goes into the project file with the program name the
  others use. Then Verify. A project without `core/` (not made from the templates) gets a warning
  first.
- **Project file** `retroworkbench.json`: the machines, where each one builds, which program it
  makes, shot length and keys. **Create a project file** writes one for existing code.
- Without a project file, Build, Run and Shot ask for the program file once per machine.

## Build, run, shot

- **Build** per machine, with the project's command.
- **Run** in the kit's emulator, in a window (in a terminal).
- **Shot:** a headless run with keys typed by a script (`wait`, `type`, `key`, `joy`, the same in
  every kit), then a screenshot and the text screen (`shot.txt`).
- **Port check before Verify:** each kit's `make ports` says up front whether its shot can start,
  or which program holds its ports (another emulator, the inspector's own); one dialog offers to
  verify the others or verify anyway. **Check ports** runs it alone. In six kits: Atari XL, C64,
  Apple II, CPC, PC, Amiga (the ST, QL and ZX Spectrum shots use no ports).
- **Verify:** build + shot, per machine, for several machines selected in the view, or
  **Verify all target machines** with one button. Old shot files are deleted first, so a failed
  shot never shows an old picture.
- **Shots panel:** all screens side by side at 4:3, screenshot and text; kept in
  `.retroworkbench/shots/` and shown again after a restart. Under every screen: the emulator and
  the compilers and assemblers that made it, and **"Built on the work of others"** - the projects
  the kit uses, with their authors and links (from each kit's `retrokit.json`). They are not ours,
  and the card says so.
- **Shot vs last good:** **Keep as good** (a button on the card, a machine's menu, or all at once)
  keeps a shot as the machine's reference; every later shot of that machine is compared with it,
  the picture pixel by pixel (a blinking cursor stays within the tolerance) and the text screen
  line by line. The card says "same picture; same text" or what changed, and shows the good shot
  next to it; Verify names the machines that changed. Kept in `.retroworkbench/good/`, or in a
  folder of the project (`"good": { "dir": ... }`) to commit and share. Shooting the same program
  twice gave "same" on all nine machines.
- **Web links:** while a machine runs, its virtual FujiNet's web UI (Atari XL, C64, Amiga,
  Apple II, PC) and the kits' test web servers show as **running** under the machine in the view
  (the state first, so a narrow view still shows it) and on its card, and open in the default browser with one click - nobody has to know the port.
  The CPC gets its M4 SD card folder instead (the emulated M4 serves no web page). The kits declare
  them (`web` in `retrokit.json`, the port from the kit's own `ports`, so a changed port is
  followed); only pages on this computer and folders inside the kit. A wrong entry is skipped
  and named under Problems: the machine still builds, runs and shoots.
- **Stop** a running emulator.
- **The project's server** (`"server"` in the project file): for programs that talk to a server of
  their own, like Quest of the Four. Start and Stop in the view, its log in an output channel of its
  own; Verify starts it when needed and stops it afterwards. One started in a terminal is left alone.

![Verify all: the hello screens of the Atari XL, C64, CPC and ZX Spectrum; the C64's FujiNet web UI running, the Atari's starts with Run](images/workbench-verify-all.png)

## Checks after a build

- **Compiler messages in the Problems view**, clickable, for cc65/ca65, SDCC, GCC, vbcc/vasm,
  Open Watcom, z88dk, C68 and RASM. Each message names machine and compiler, so a shared core
  shows every machine's errors. A build that exits with 0 despite errors counts as failed (C68).
- **Memory check:** the program's size against the kit's limits (from the linker map, or from the
  executable's header on the ST, Amiga and QL), e.g. "21.4 KB of 39.0 KB (55 %)". Above 90 % a
  warning, above 100 % the build fails.
- **Size overview:** one table above the shots for all machines built: file size, memory used and
  free, warnings. After Verify it is also in the output.
- **Disk images:** with `"disk": true` the kit's `make disk` writes an image after every good
  build: `.atr`, `.d64`, `.po`, `.dsk`, `.tap`, `.st`, QL `.img`, PC `.img`, `.adf`. **Make disk
  image** writes one at any time.
- **Compare text screens:** every machine's `shot.txt` against a reference machine, word by word
  (32, 40 and 80 columns compare), with patterns to ignore. Each card says "same text" or what
  differs. First real find: the Apple II client of Retro Game Battle showed an old build number.

## Emulators through MCP

- **Start the emulator for MCP** (`make mcp`), then the workbench talks to the kit's MCP server.
- **Call an MCP tool:** pick a tool, give its arguments; text in the output, screenshots in the
  panel.
- **Inspector** per machine: the text screen (refreshed every second), type text, press keys,
  joystick, hex dump, pause / continue / step / step over / step out, registers, breakpoints. After
  every stop: the disassembled code around the program counter with the program's own names, the
  function it stands in (one click opens it in the C source) and a **watch list** of variables,
  changed values in colour. What a kit's server cannot do is greyed out with the reason.

![The inspector on a C64, stopped at a breakpoint: registers, code with names, watched variables, the C source beside it](images/workbench-inspector.png)

## AI agents

- **Write the MCP config** for VS Code (`.vscode/mcp.json`) and Claude Code (`.mcp.json`): one
  server per target machine; other servers in the files stay.
- **Sync AGENTS.md**: a block per machine with the build and shot commands, the key script and
  where the shot files land; `CLAUDE.md` imports it. Own text stays untouched.
- The AI stays outside the extension: any agent can use the kits through these files.
  [docs/howto-claude-code.md](howto-claude-code.md) shows Claude Code writing a network program for
  one machine and porting it to the other eight.

## Getting started and installing

- **Get Started page** (a VS Code walkthrough): get and set up kits, start a project, Verify all.
- **Restricted Mode:** in a folder that is not trusted, nothing runs; the view says why.

![The Get Started page](images/workbench-get-started.png)
![Restricted Mode: the Machines view explains why the workbench is switched off](images/workbench-restricted.png)
- **Package:** `tools/package.py` makes a `.vsix` with Python alone (no Node, no npm). Install:
  `code --install-extension`. [INSTALL.md](../INSTALL.md) covers the setup.

## Tested

- 115 unit tests, and an integration test in a real VS Code (24 steps; 25 on the installed
  package, which also checks that the package itself runs - 25/25 on `v0.1.1`). Newest additions: version-like
  tags with a suffix (`v3.0-beta`) never count as the newest tag; kits linked into `devkits/` are found. The screenshots here come from real runs too (`extension/tools/tour.sh`).
- Each new command ran in the real VS Code test: a kit cloned through Get kits, the C64 setup in
  a terminal, the ZX Spectrum added to a project, a C64 shot kept as good and compared again, the
  C64's FujiNet web UI found running and handed to the browser, the versions of all nine kits
  read and one copied.
- Pinning: fresh clones of cc65, binutils and GCC landed on the pinned commits (the GCC branch had
  already moved on - a setup today would have built another compiler); the C64 kit's cc65 rebuilt
  at its pin gave byte-identical programs. `make versions` at once found a kit part on this
  computer that is older than its pin (the CPC's optional fujinet library); it was brought to
  the pin before tagging.
- Tags: before `v1.0` every kit was clean and pushed, `make check` ready, and its own sample shot
  (hello screens; the Apple II boots FujiNet's CONFIG, the PC FreeDOS with the FujiNet driver).
  Get kits cloned the ZX Spectrum kit from GitHub at `v1.0`.
  The pickers and dialogs of Get kits, Set up and Add a machine, and a web link's click into the
  real browser, were not tried by hand yet.
- Real projects: Quest of the Four (nine clients built, shot and in the game against a local
  server), Retro Game Battle (four clients through the menu), Retro Weather (nine machines), and a
  nine-machine project made by New project.

## Not yet

- The workbench on Windows (WSL2) is only partly tested: install, Get kits and the setups of seven kits work;
  New project, Verify, Run and the web links are next ([TEST-macos-windows.md](TEST-macos-windows.md)).
- Macs: Apple Silicon only; Intel Macs are not supported.
- The full machine layer (`platform/`): the wire text calls, `rp_putc` and `rp_cursor` are only in the draft.
- Next line does not go into a called function: set a breakpoint in it. Static variables have no names on the Amiga,
  CPC and QL. On the PC the listing (kit from `v1.12` on) does not explain its instructions.
- No marketplace release: the `.vsix` comes from the GitHub releases (or `get-workbench.sh`).
- A full fresh setup of a kit with the pinned versions was not run (hours per kit); the pins
  were checked against the tools built here instead.
- A container with all kits (idea, for when the workbench goes public): no image to download -
  the nine built kits alone are 2.2 GB, too much to hand out, and some parts may not be passed on
  (the Amiga's vbcc and vasm, ProDOS; the IBM AT ROMs and the Kickstart are the user's own anyway). Instead a
  README on how to build the container yourself from the tagged kits. All nine emulators draw into
  normal X11 windows, so Run could show them in the browser (virtual screen + noVNC or Xpra);
  sound, OpenGL and special keys would need testing. First the Windows test.
- **Platform plan** (2026-12-23): ship scripts, never machine images - everything builds on the
  user's computer from the tagged kits.
  1. Finish the tests: Windows in WSL2 (WSL2 is a small Linux VM that Microsoft maintains for us);
     the macOS tests are done (2026-12-26).
  2. ~~macOS setups for the other five kits~~ - done 2026-12-26: all nine kits set up on macOS,
     Open Watcom included; only vbcc stayed out (the Amiga kit takes amiga-gcc there).
  3. A script for a small Debian VM on the Mac (Lima; VS Code connects with Remote-SSH, as with
     WSL) - not needed any more, as nothing stays Linux-only. A finished VM image is what FujiNet once offered and
     dropped: an OS to keep updated, gigabytes to host, users on old images.
  4. When going public: the README for building the container yourself.
