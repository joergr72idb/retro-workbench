# Retro Workbench - the VS Code extension

<p align="center"><img src="media/banner.png" alt="Prompt &amp; Solder: vintage computing and networking - 8-bit and 16-bit, MCP servers, retro hardware. It was all already there - just recombined while sucking a lot of energy!"></p>

One dashboard for the retro development kits: it finds the kits, checks them, builds and
screenshots a program on several machines, and connects to a running emulator through the kit's
MCP server. The kits do all the work (`make check`, `make`, `make run`, `make shot`, `make mcp`);
the extension reads each kit's `retrokit.json` and calls them. See [../CONCEPT.md](../CONCEPT.md).

This page is the reference. To learn the workbench task by task, read the [handbook](../docs/HANDBOOK.md).

Plain JavaScript, no dependencies, no build step.

![Quest of the Four: nine machines in the shots panel](../examples/vscode-quest-of-the-four.png)

*Quest of the Four: all nine clients built, shot and in the game against a local server - the
Machines view on the left, the shots panel on the right.*

![Retro Game Battle: four machines at the game menu](../examples/vscode-retro-game-battle.png)

*Retro Game Battle: the four C clients through the menu (server, PIN, game 1) to "waiting for
opponent", the other installed kits below.*

The screenshots are taken by `RWB_PROJECT=<project> RWB_SCREENSHOT=<file.png> tools/itest.sh`
(VS Code as an X11 window through Xwayland, captured with ImageMagick's `import`). The panel
shows the last shots of a project after a restart, and every screen at 4:3, as the machines'
monitors did.

## Try it

```sh
code --extensionDevelopmentPath=$PWD /path/to/your/project
```

On its first start the extension opens its **Get Started** page (a VS Code walkthrough: the
Prompt & Solder badge and four steps - kits, project, build and shot); later through
**Retro Workbench: Welcome** in the command palette, or Help > Welcome.

![The Get Started page: four steps and the Prompt & Solder badge](../docs/images/workbench-get-started.png)

**Get kits** (the view's `...` menu, the empty view, a target machine without a kit, or the
command palette, 2026-12-22): a list of the ten public kits not found yet; the chosen ones are
cloned from GitHub (`git clone`, never asking for a password) next to the open folder, into a kit
folder of the settings, or into a chosen folder, which is then added to
`retroWorkbench.kitFolders`. A folder of that name that is there already is left alone.
Each kit comes at its **newest version tag** (`v1.0`, ...: a tested set - the setup pins every
tool, the tag's message lists them); a kit without tags comes at its newest state. The kit is
then on no branch; an update (below) takes it to a newer set.

**Updates** (2026-12-30): the first line of the view shows the workbench's version, each kit's row its
own (`v1.11`; `v1.11+2`: two commits later). Once a day the workbench asks GitHub for the list of
versions (`git ls-remote`; nothing about you or your project is sent; setting
`retroWorkbench.checkForUpdates` switches it off, **Check for updates** in the `...` menu asks now).
Newer ones stand on top of the view: a click takes a kit to its newest version tag, or downloads the
workbench's new package, checks it against the release's `SHA256SUMS` and installs it. A kit with
files you have changed, or commits of your own, is left alone and the notice says so. What a kit has
built stays; when a new version needs a tool built again, the notice says that and **Build again**
runs only that part of the setup in a terminal. **What is new** shows the versions' own notes.
**Set up** (a not-ready machine's button, its menu, or for several kits from the `...` menu) runs
each kit's `setup.linux` / `setup.macos` script from its `retrokit.json`, one after another in a
terminal: they build the tools into the kit and never use sudo, a missing system package comes as
an apt line to run in your own terminal. The terminal waits for Enter; closing it checks the kits
again.

In a folder that is not trusted (Restricted Mode) nothing runs, and the view says why:

![Restricted Mode: the Machines view explains why the workbench is switched off](../docs/images/workbench-restricted.png)

The **Retro Workbench** icon in the activity bar (the robot of the badge) opens the **Machines** view:

- **Kits** are found next to the opened folder (its parent folder), in its `devkits/` folder, and
  in the folders of the setting `retroWorkbench.kitFolders`. The first kit for a machine wins;
  copies that are not used, and broken `retrokit.json` files, are listed under **Problems**.
  Each kit shows its `make check` result: ready, or not ready (run the kit's setup script).
- Per machine: **Build**, **Run** (in a terminal, with the emulator window), **Shot** (headless run;
  the screenshot and the text screen appear in the **shots panel**), **Stop**, **Start the emulator
  for MCP** (`make mcp` in a terminal, then the extension connects to the kit's MCP server over stdio)
  and **Call an MCP tool** (pick a tool, give its arguments as JSON; text goes to the output
  "Retro Workbench", screenshots to the panel).
- **A picture big** (2026-12-30): a click on a picture in the shots panel or the inspector shows it as
  large as the page; the arrow keys go to the next machine, **Whole window** puts the page over all
  editors, Esc goes back. **Run** on a card (and in the big view) opens the emulator in its own
  window. The program starts from its beginning there: the picture came from a hidden run that has
  ended.
- **Open the Investigator** (the magnifying glass on every machine): the inspector,
  right at its Investigator. Without the emulator it says so, and goes there after **Start emulator**.
- **The (?) page** (all machines), a button in the inspector, also without an emulator: the
  machine in short (CPU, picture, sound, interrupts), its memory map with the places your program takes and where the
  program counter stands, and all instructions of its CPU with flags, opcodes and cycles; the field above the list finds
  by name, word, opcode or addressing mode. **Look** shows the bytes of an area. Each line names a book and its page; with your
  own PDFs in a folder (setting `retroWorkbench.libraryFolder`) a click opens the book.
  **Point at an instruction** in the program listing, and the line under it says what it does, its flags and cycles, and
  what lies at its address (`$D400 is in $D400-$D7FF: SID`).
  On the machines with a Z80 the page also has the **ports** and the **restarts** (what `RST $28` calls), and the CPC's times are
  in microseconds, as its gate array makes them. On the machines with a 68000 it has the **traps** (what `TRAP #1` calls), and as
  programs have no fixed place there, the map shows yours when it runs: start it, then press **?** again.
  On the PC it has the ports, the **interrupts** (`INT 10h`, `INT 21h`, ...) and the instructions as a list; the program listing (kit from `v1.12` on) does not explain them.
- **Open the inspector** (on a machine with an MCP server, or from the command palette): a panel
  per machine over the kit's MCP server (stdio). Start emulator (`make mcp` in a terminal) or
  Connect, then: the text screen (Refresh, or every second; machines without a text screen tool,
  like the QL, show a screenshot), Type text, Press a key (the field takes the kit's key names, its
  tooltip lists them; Return/Space/Esc buttons use the kit's own names), joystick ↑↓←→ and Fire
  where the kit has a joystick, a hex dump (address, length), Pause / Continue / Step / Step over /
  Step out / Registers, and breakpoints (Add an address or name, List, Clear). After every stop - a
  breakpoint too - it shows the registers, the disassembled code around the program counter, the
  function and the C line it stands in (`main.c:14  score += step;`) and the watched values. The code has
  each C line above its instructions; **Open** jumps to the line in the source, where it stays marked at every
  stop. A breakpoint can be a C line too: `main.c:14`.
  **Next line** (2026-12-29) runs to the beginning of the next C line; called functions run as a whole, and a breakpoint in
  one of them stops there. At the end of a function it goes on in the caller; a loop written in one line takes one press
  per round. If a call does not come back (it waits for a key, say), the inspector says so: the C64, Atari XL and Atari ST run on
  and stop when it does, the others are paused after 5 seconds. (Atari XL: type that key in the emulator's window, one sent from the inspector
  makes atari800 forget where to stop.) On the QL, C68 counts a loop's condition to the line before the loop's end. **Start program** (QL, CPC) types the start command; the other machines start it by
  themselves. **Watch** keeps a list of variables per machine (name or address, `int` or 1 to 16 bytes, hex and
  decimal in the machine's byte order), refreshed at every stop or every second, changes in colour.
  Names (`score`, `score+1`, `main`) come from the program's label file or map; they work on
  all ten machines. The Amiga, Atari ST, QL and PC load a program anywhere in memory: the
  inspector looks it up in the system's own process list, compares the code with the program file and
  counts from there. Static variables are known on the ZX Spectrum and the TI-99/4A, and on the C64, Atari XL, Apple II, ST and PC (projects
  made since 2026-12-28; older ones know the names used in more than one file, an older QL project
  none: it needs `-ms` in its `qcc` line), not on the Amiga, CPC and QL.
  **The C line** (2026-12-29) comes from `build/NAME.lines`, which the kits' `tools/clines.py` writes at every build of
  a project made with kits from that day on; the program itself stays byte for byte the same. Older projects show
  the function, as before (the kit's new `template/platforms/<machine>/Makefile` can replace an unchanged one). A small function that the compiler
  builds into its caller has its lines there too. A breakpoint on a line is set at every separate piece of its code: in both places then, and
  for a loop in front of it and in every round (a `for` line can stop twice a round). No lines in the ROM,
  in libraries and with vbcc on the Amiga; the Amiga has breakpoints and steps with its kit from `v1.9` on (FS-UAE has to be built again: `tools/setup-linux.sh fs-uae`).
  **The Investigator** (Atari XL 2026-12-29, C64 2026-12-30 with its kit from `v1.11` on, ZX Spectrum, CPC and Apple II the same day, Atari ST, Amiga, QL and PC 2026-12-31, TI-99/4A 2027-01-01) is for programs without a source, as the Turbo Freezer once was. Search for a value
  you see on the screen (3 lives), lose one, **Search on** for 2, until a few places are left; a value the screen does not show
  (an energy bar) begins with *unknown* and goes on with *went down*, *stayed the same* and so on. **Change** writes `=9` (a value) or `A9 00 EA`
  (bytes); if the screen does not follow, it was a copy: **Undo**, and try the next place. **Who writes?** stops the machine at the
  instruction that changes the value, and a breakpoint `read:$D00C` at the one that reads an address (here GTIA's collision register
  of player 0 with the players). **Disarm** beside an instruction takes its effect away without moving anything: a load brings 0, others
  become `NOP`s; returns, jumps and `PHA`/`PLA` have no such button. All changes are in the emulator's memory only, never in the file.
  **Freeze** saves the whole machine under a name (*before the boss*), **Restore** brings it back, also tomorrow in an emulator that was
  started again: memory, registers, screen, and the list of changes with its Undo. It stays running or stopped as it was. The freezes are in
  `.retroworkbench/freezes/`, out of Git (they contain the game). Not in them: what is on the disk, and the FujiNet's connections.
  On the **C64** the collision register of the sprites is `read:$D01E`. VICE stops behind the instruction that did it and the inspector says which one it was: **Disarm** is on
  that line, just above the marked one. RAM under the ROMs is searched and changed too; an instruction in the ROM cannot be disarmed, the one that calls it can.
  Needs the Atari XL kit from `v1.11` on.
  On the **Apple II** (kit from `v1.9` on, nothing to build by hand) it searches the main memory and, from `$D000`, the RAM of the language card under the ROM, whatever is switched in
  at that moment; the auxiliary memory is not searched. `$C000-$CFFF` are switches: reading one can already switch it, so they are not touched. The machine has no collision register, a game compares positions
  itself: look for them as for any value and use **Who writes?** or a breakpoint `read:` there. The emulator stops behind the instruction, the inspector says which one it was. A **Restore** takes
  1 to 2 seconds here, until the FujiNet has called again.
  On the **Atari ST** (kit from `v1.12` on, nothing to build), the **Amiga** (`v1.12`, its FS-UAE built again) and the **QL** (`v1.13`, its sQLux built again) values are often two or four bytes, the high
  byte first: search with **2 bytes** too, and **Who writes?** then watches both. These emulators stop when a value has changed, not when it is read: there is no `read:`. A load from memory becomes
  `CLR`, which sets the flags as a 0 would; `MOVE` to an address register, jumps, returns and the stack have no **Disarm**. A program may lie somewhere else after the next start, and its values with it.
  A state of the QL with an open file or serial line comes back only while that is still open.
  On the **PC** (kit from `v1.12` on, nothing to build) addresses are linear, `0x27B76`, and the low byte comes first. `read:` works. There is no Freeze and Restore: 86Box cannot save its state.
  On the **TI-99/4A** (kit from `v1.0` on) the high byte comes first, as on the 68000 machines: search with **2 bytes** too. `read:` works, and Freeze and Restore. **Disarm** works in programs from a disk or a TIPI;
  a cartridge is ROM and cannot be changed.
  On the **ZX Spectrum** (kit from `v1.13` on, its Fuse built again) and the **CPC** (kit from `v1.9` on, nothing to build) the processor is a Z80: a load of one byte (`LD A,(HL)`) has no room for
  a 0, so it becomes `XOR A`, which changes the flags too, and the button says so; loads into other registers with one byte, `PUSH`/`POP`, `EX`, `RST`, `IN` and jumps have no **Disarm**. A subroutine that
  takes its parameters off the stack itself must not be disarmed at its `CALL`: **Freeze** before you try. The Spectrum's ROM is not searched. On the CPC the ROMs lie over RAM and the
  emulator shows only what the processor sees: when the ROM is on at the moment of the search, the panel says which part was not searched (places found there before stay in the list);
  run on for a moment and pause again. The CPC has no **Freeze**: its emulator can load a snapshot over its interface, but not save one.
  **Chips** (Atari XL, kit from `v1.12` on, 2026-12-29) shows what the program has written into ANTIC, GTIA, POKEY and PIA, with its meaning
  (`COLPM0 $D012 $46: colour 4, brightness 6 of 14`). Most of these registers cannot be read: a hex dump of `$D012` shows something else. It is
  refreshed at every stop, what is new is in colour; at a line under the mouse, **Who writes?** stops at the next instruction that writes there
  (for a colour with a shadow that is often the system's own copying: change the shadow, or go on until the program itself writes).
  On the **Amiga** (kit from `v1.11` on, its FS-UAE built again, 2026-12-29) the panel shows Agnus, the copper list as text, Denise with the colours,
  sprites, blitter, Paula and the two CIAs, and beside every value who wrote it last: a function of your program, an address in the system, or
  the copper, and in which line of the picture (`AUD0PER $DFF0A6 $069E: 2094 samples a second (PAL): 262 Hz if it is one wave; rp_tone, line 144`).
  **Who writes?** stops after the next write, also by the copper. A click on a chip's name folds it.
  On the **C64** (kit from `v1.10` on, nothing to build, 2026-12-30): VIC-II, the sprites that are on, the SID with pitch, wave and envelope of each voice, the
  processor port and the CIAs (`FREQ1 $D400-D401 $22CE: 523 Hz (PAL)`). The SID can only be written; the raster interrupt's line, the CIAs' interrupt masks and
  the timers' start values cannot be read back either, only the emulator knows them.
  On the **Atari ST** (kit from `v1.10` on, nothing to build, 2026-12-30): the picture's address and mode, the 16 colours, the YM2149 with pitch, level, mixer and envelope, the MFP with its
  interrupts and timers (`TONE A R0-1 $11C: 440 Hz, about A4`). The sound registers have no addresses of their own: **Who writes?** stops when the program selects the
  register, and again when it writes the value. An ST gives back a timer's running counter, the panel shows its start value.
  On the **Apple II** (kit from `v1.8` on, 2026-12-30): the soft switches, which are on or off and have no value: picture, memory banks, ROMs (`PAGE2 $C054-C055 off: page 1`). A read switches too, so
  **Who writes?** stops at both, also at the speaker. On the **PC** (from `v1.11` on): the CGA's 6845, timer and speaker, the interrupt masks, COM1 (`Divisor $000C: 9600 baud`) and what the BIOS keeps of the
  picture; a tone's pitch cannot be read back, and **Who writes?** is only at the BIOS's variables, 86Box does not stop at ports. On the **QL** (from `v1.12` on): what QDOS notes of the two
  chips; not the sound and the serial speed, which sQLux does itself. On the **ZX Spectrum** (from `v1.12` on): border, speaker and MIC of port `$FE`, the Spectranet's paging and its
  network chip, some system variables. Nothing to build for the four.
  On the **TI-99/4A** (kit from `v1.0` on): the picture chip's eight registers, the sound chip with the pitch of each voice, and what the console's ROM notes in its small RAM (`R7 $F4: border dark blue`).
  The registers have no addresses: **Who writes?** stops at `write:R7`.
  **Registers can be changed** (Atari XL from `v1.12` on, Amiga from `v1.11` on, C64 from `v1.10` on, Atari ST from `v1.10` on, PC from `v1.11` on, Apple II, QL, TI-99/4A) while the machine stands still: pick one under the registers, type `$10`, `16`, or for the program
  counter also a name or `main.c:24`, **Set**. **Go here** beside an instruction sets the program counter to it: what is in between is
  left out once, where **Disarm** leaves it out for good. Go here does not repair the stack: stay inside the same function.
  The Investigator's program needs no source and no build: `"machines": { "atari-xl": { "program": "GAME.xex" } }` in a project file is enough; a disk image
  (`GAME.atr`) works too with the Atari XL kit from `v1.10` on. Games
  often keep one life less than they show, or a digit as a character: then search with *unknown*.
  What a kit's server lacks is greyed out
  with the reason; the panel reads it from the server's tool list (2026-12-22).
- **Report a problem** (a machine's menu, the view's `...` menu, or the view itself when no kit is found): asks
  what happened and writes one zip with everything somebody needs to help: the versions of the workbench, VS
  Code, the system and the kits, `make check`, the end of the kit's newest logs, the last shot, the project
  file and the last output. Home folder, login, computer and WLAN name, mail and network addresses and
  passwords are taken out. The report opens for you to look over (save a change and the zip follows);
  **nothing is sent**, you decide who gets it. The zips are in `.retroworkbench/reports/`.
- **Send to the real machine** (menu of a machine in the project): builds, then sends the program where
  you said the first time. **A folder** gets a disk image from the kit's `make disk`: the folder your
  TNFS server shares (a FujiNet mounts it from there) or an SD card. **The CPC's M4 card** gets the
  program over the network and starts it. The places are in your own VS Code settings (**Retro
  Workbench: Real Machines**), never in the project, e.g. `{ "c64": "/srv/tnfs/c64",
  "cpc": "m4://192.168.1.50" }`. It asks before it replaces a file it did not send itself.
- **Verify** (per machine, or on several machines selected with Ctrl/Shift in the view): build,
  delete the old shot files, shot, and refresh the panel, one machine after another (kits share
  ports). A shot that writes nothing shows no old picture. **Verify all target machines** (the
  button above the view) does it for every target of the project and shows all screens side by side.
- **Port check before Verify** (2026-12-22): before the first build, every chosen machine's kit
  runs its `make ports` (`commands.ports`), all at once: can its shot start, or does another
  program hold its ports - another emulator, or the inspector's own (`make mcp`). Taken ports
  bring one dialog with what holds them (pid and command line): **Verify the others**, **Verify
  anyway**, or Cancel. Kits without `make ports` count as free. **Check ports** (the view's `...`
  menu, a machine's menu, or the command palette) runs the same check alone.
- **Toolchain and credits on every card** (2026-12-22): under each shot the kit's emulator and
  its compiler or assembler per language (`emulator`, `languages` in `retrokit.json`), and a line
  "Built on the work of others" naming the projects the kit uses (`credits`); opened, it shows
  who made each one, what it does there, and a link. The Machines view shows each machine with
  a small computer icon in its maker's colour (`vendor`: Atari, Commodore, Apple, Amstrad,
  Sinclair, IBM - `media/vendors/`; plain icons, no logos); a spinner while busy, an error mark when the kit is not ready.
- **Web links** (2026-12-22): the pages that belong to a running machine, so nobody has to know
  the port - the virtual FujiNet's web UI (Atari XL, C64, Amiga, Apple II, PC) and the kits' test
  web servers - plus folders such as the CPC's M4 SD card (the emulated M4 serves no web page).
  Each machine in the view lists them, and every card of the shots panel too; a page shows
  **running** while its port answers on 127.0.0.1 (checked every 3 s while the view or the panel
  is open) and **starts with Run** while not. A click opens a page in your **default browser**
  and a folder in the file manager. The kit declares them (`web` in `retrokit.json`, the port from
  its `ports`); a wrong entry is skipped and named under Problems, the kit works on.
- **Versions on this computer** (2026-12-22): after a good `make check` the workbench runs the
  kit's `make versions` - the kit's own commit, every source checkout with its tag or commit
  (`(patched)` where the kit applies its patch), versions in download names, and tools from apt
  or Homebrew. A machine in the view shows them in one line (all in the tooltip; a click or
  **Copy the kit's versions** puts them on the clipboard for a bug report), each card under
  **Versions on this computer**. The kits pin what they build (tags or commits in their setup
  scripts); for tools from apt `make check` names the tested version and prints a **note** when
  yours differs (CPC: SDCC, ST: Hatari) - shown as a warning under the machine and on its card,
  the kit stays ready.
- **Shot vs last good** (2026-12-22): **Keep as good** - the button on a card of the shots panel,
  a machine's menu, or **Keep all last shots as good** in the view's `...` menu - keeps the last
  shot (`shot.png` and `shot.txt`) as the machine's good one. Every later shot of that machine is
  compared with it: the picture pixel by pixel (under 0.5 % of the pixels counts as the same, so a
  blinking cursor raises no alarm; another size counts as changed) and the text screen line by line
  (trailing blanks ignored). The card says "same picture; same text", or what changed with the
  first lines gone (`-`) and new (`+`), and shows the good shot under it. **Verify** names the
  machines whose screen changed. The panel runs only its own script (a nonce in its
  content security policy).
- **Compiler messages in the Problems view**: after each build the workbench reads the output of
  cc65, ca65, SDCC (with its assembler sdasz80), GCC, vbcc and vasm (Amiga), Open Watcom (PC),
  z88dk (ZX Spectrum), C68 (QL) and RASM (CPC) and lists errors and warnings with file and line,
  clickable. A build that exits with 0 although the compiler reported errors counts as failed
  (C68's `qcc` does that, and keeps the old program file). The source column names the machine and the compiler (`c64 (cc65)`,
  `atari-st (gcc)`), so a shared C core built by several kits shows every machine's messages; a
  good build takes only its own machine's messages away. Paths are resolved from the build folder,
  through `make[1]: Entering directory` lines, and, for a build that changed folder itself, by
  looking below it (one match only). Linker messages carry no line and stay in the output
  "Retro Workbench". (VS Code's own problem matchers only watch tasks; the workbench runs make
  itself, so it reads the output.)
- **Memory check**: after a good build of a project target the workbench compares the program's
  size with the kit's limits (`memory` in `retrokit.json`, see `kits/README.md`): from the linker
  map on the 8-bit machines and the PC (it includes BSS and the stack), from the executable's header
  on the Atari ST, Amiga and QL. The machine shows `memory: RAM: ends at $758E (with 2.0 KB stack),
  limit $BC20: 21.4 KB of 39.0 KB (55 %)`; above 90 % a warning, above 100 % an error in the
  Problems view, on the machine's line in `retroworkbench.json`, and the build counts as failed
  (Verify takes no shot). The map is found through `"map"` in the project file, beside the program,
  or as the only `.map` below the machine's folder; without one the machine shows why it was not
  checked.
- **Size overview** (2026-12-27): the shots panel starts with a table of all project machines built
  since VS Code started: file size (the whole disk image where the project names one), memory used and free per area, how full it is, and the
  number of compiler warnings. A machine that is nearly full, too big, failed or not checked is
  marked. After **Verify** the same table is in the output "Retro Workbench".
- For AI agents (the `...` menu above the view):
  - **Write the MCP config** adds a server per target machine to `.vscode/mcp.json` (VS Code) and
    `.mcp.json` (Claude Code): the kit's stdio server (`python3 <kit>/tools/xx_mcp.py`, an
    absolute path, so keep these files out of git), not `make mcp`, which starts the emulator the
    server talks to. Other servers in the files stay; servers of machines no longer targeted go.
    Files with comments (JSONC) are not touched.
  - **Sync AGENTS.md** writes a block per target machine between
    `<!-- retro-workbench:begin ... -->` and `<!-- retro-workbench:end -->`: kit, program, build and
    shot commands (with `PROGRAM=`, `SHOT_MS=`, `KEYS=`), the key script and its `wait`, where the shot
    files land, and how to start the emulator for the MCP server. Paths are relative to the project,
    so the file can be committed. Text outside the markers is never changed. `CLAUDE.md` gets the
    line `@AGENTS.md` (once), so Claude Code reads the same block.

Without a project file, Build/Shot/Run ask for the program file once per machine.

![The inspector on a C64, stopped at a breakpoint: registers, code with names, watched variables, the C source beside it](../docs/images/workbench-inspector.png)

*The inspector on the C64, stopped at a breakpoint on the C line `main.c:14`: the line, registers, the code with the
program's own names, two watched variables, and the function in the C source, opened from the
inspector (`RWB_INSPECT=1 RWB_SCREENSHOT=file.png RWB_PROJECT=folder tools/itest.sh`).*

## Install as a package

`tools/package.py` packs the extension as `../dist/retro-workbench-<version>.vsix` - VS Code's
installer format, made with Python alone (no Node, npm or `vsce`). It holds what runs:
`package.json`, this README, `LICENSE`, `src/` and `media/`; no tests, no tools. Same sources give
the same bytes (fixed file order and timestamps).
The packed README is this one for VS Code's extension page, which loads images from https only:
local images are left out (the logo is the page's icon), links outside the package point to the
GitHub repository.

```sh
python3 -I tools/package.py
code --install-extension ../dist/retro-workbench-0.1.29.vsix
```

Raise `version` in `package.json` for a new release: VS Code installs a .vsix over an older
version, not over the same one (uninstall first, or install with `--force`).
`RWB_VSIX=../dist/retro-workbench-<version>.vsix tools/itest.sh` installs the package into the
test's own VS Code profile and runs every integration step on that copy (the first step checks it
runs from the installed folder and carries no tests).

## The project file: `retroworkbench.json`

In the top folder of the project. Two commands write one:

- **New project** (command palette, the view's `...` menu, or the Get Started page) starts a new
  program: pick a place (this folder, if it has no project file yet, or a new folder), a name and
  the machines. Each kit's own `make new` (retrokit.json `commands.new`) writes `core/` (once,
  shared) and `platforms/<machine>/`; the workbench asks each machine's Makefile for its program
  (`make -s program`, the kit's `template.program`) and writes `retroworkbench.json`. Then
  **Verify all target machines** builds and shoots every one: a hello screen with the machine's
  name. A project that is not next to a kit (nor has it in `devkits/`) gets `make DEV=<kit>` as the
  machine's build, and the kit folders in its `.vscode/settings.json` (`retroWorkbench.kitFolders`),
  so its own window finds them. Paths with spaces are refused: make splits them. Kits without
  `make new` are not offered. The same works without the workbench: `make new DIR=../my-game` in
  each kit.
- **Add a machine** (the view's `...` menu, the + on a kit under Other kits, or the command palette,
  2026-12-22) adds machines to the open project: the kits it does not have yet that have
  `make new`. Each kit's `make new` writes `platforms/<machine>/` (files already in `core/` stay:
  the machine builds your program), with the program name the project's machines share (else
  the project's name); the machine is added to `retroworkbench.json`, everything else in it is
  kept (the file is written again with two spaces). A project without `core/` (one not made from
  the templates) gets a warning first: the kit would put its hello program there. Then **Verify**.
- **Create a project file** writes one for code you have, for the machines you pick (the paths are
  guesses: correct `dir` and `program`).

With kits from 2026-12-29 on, a new project's program can use the network on every machine with one line,
`#include "rp_net.h"`; the calls are described in the project's `core/rp_net.h`.

**With a server:** after the machines, New project asks whether the program comes with a server for the network:

| | The program on every machine | The server (`server/`, Python, nothing to install) |
|---|---|---|
| High score list | a five-second game, then the ten best of all machines | keeps the list; also a web page |
| Chat | reads and types messages | passes them on; the browser can take part |
| Turn-based game for two | three in a row | knows the rules and whose turn it is; the browser can be the second player |

They are starts to change: the game in `play()` for yours, the rules in the server's class `Board`, a new question to the
server as one more function in the list of routes. **Start** the server in the view (first line under the project), then **Run** the
machines; its web page is `http://127.0.0.1:PORT/`. Verify starts and stops it by itself.

- Real machines: start the server in a terminal with `python3 server/highscore.py --lan` (or `chat.py`, `turns.py`); it prints the line for
  `core/server.h`. Without `--lan` it only answers this computer. It has no passwords and no encryption: for your
  own network, not for the internet.
- The folder may have no `core/` or `server/` yet: nothing of yours is overwritten.
- The CPC, Atari ST, ZX Spectrum and QL need one more download for the network (`make` says which).
- **Start the emulator for MCP** (the inspector) on the Atari ST and the QL has no network: there use Run, Shot and Verify.

New project, step by step: where it goes, the machines, the result (the project in the view,
`core/main.c` open), and Verify all on the four machines:

![New project: in this folder or in a new folder](../docs/images/workbench-new-project-where.png)
![New project: four machines ticked](../docs/images/workbench-new-project-machines.png)
![After New project: the four machines in the view, core/main.c open](../docs/images/workbench-new-project-done.png)
![Verify all: the hello screens of the Atari XL, C64, CPC and ZX Spectrum; the C64's FujiNet web UI running, the Atari's starts with Run](../docs/images/workbench-verify-all.png)

```json
{
  "retroworkbench": "0.1",
  "name": "My game",
  "shot": { "ms": 8000, "keys": "" },
  "machines": {
    "c64":      { "dir": "platforms/c64", "build": "make", "program": "platforms/c64/game.prg" },
    "atari-xl": { "dir": "platforms/atari-xl", "build": "make", "program": "platforms/atari-xl/game.xex",
                  "shot": { "ms": 12000, "keys": "wait 3000ms; key SPACE" } }
  }
}
```

- `machines`: the key is the kit's `machine` name. `program` (required) is the file the kit gets
  as `PROGRAM=`. `build` is run in `dir` (default: `make` in the project folder; `null` = nothing
  to build).
- `shot`: run length in milliseconds and a key script (the core every kit understands: `wait Nms`,
  `type TEXT` with `\n` for Return, `key NAME`, `joy DIR`), for all machines or per machine.
- `shot.command` (per machine, optional): the project's own shot instead of the kit's, for a client
  that needs something around the emulator (a serial bridge, a network driver). It runs in `dir`
  with the same `{ms}`, `{keys}` and `{file}` as the kit commands; `shot.outputs` lists what it
  writes, relative to `dir` (default `build/shot.png`, `build/shot.txt`). Example:
  `"shot": { "ms": 40000, "command": "make shot SHOT_MS={ms} KEYS={keys}" }`.
- Shots are copied to `.retroworkbench/shots/<machine>/` in the project (with a `.gitignore` that
  keeps them out of git), so the next shot in the same kit does not overwrite them.
- `disk` (optional, 2026-12-22): `true` makes a disk image after every good build (the kit's
  `make disk`, `commands.disk` in its `retrokit.json`), for all machines at the top or per machine:
  `true`, `false`, or the image's path. Without a path it goes beside the program with the kit's
  extension (`game.prg` -> `game.d64`); a program that is an image already (`.po`, `.tap`) is copied
  onto itself. A failed image fails the build. The tree shows a `disk` line per machine, and **Make
  disk image** (machine context menu) writes one at any time, also without `"disk"` in the file.
  Formats: `.atr`, `.d64`, `.po`, `.dsk`, `.tap`, `.st`, QL `.img`, PC `.img`, `.adf`: the table in
  [kits/README.md](../kits/README.md#disk-images-2026-12-22).
- `tests` (optional, 2026-12-29): keys, and the text that has to be on the screen then.

  ```json
  "tests": [
    { "name": "says hello",  "expect": ["PRESS KEYS"] },
    { "name": "counts keys", "keys": "type AB", "expect": ["**"], "not": ["ERROR"] }
  ]
  ```

  A test begins where the machine's shot stands: at its shot `ms`, with its shot `keys` pressed. So one test fits
  machines that start in 5 seconds and in 20. Without `keys` it looks at the shot itself and costs no time; with `keys`
  the program is started again, the keys are pressed, and `ms` later (default 1500) the screen is read. `keys` is a
  key script with the steps that every kit knows: `type`, `key`, `joy`, `wait 500ms`. `expect`: all of these texts;
  `not`: none of them; `"/SCORE [0-9]+/"` is a regular expression. Upper and lower case count the same, and a text may go
  over a line end (32, 40 and 80 columns). `machines`: only these. **Verify** runs the tests after each machine's shot, **Run
  the tests** (command, machine context menu) runs them without building. A failed test makes that machine's Verify fail: its card
  shows what was missing and the screen, and the Problems view leads to the test. The kit has to read the
  screen's text (`shot.txt`): own characters come out as `?`. New project writes the two tests above for its first program.
- `run` (optional, per machine): `"make run"`. The project's own command for **Run**, in the machine's `dir`, for a program that needs
  something beside the emulator (Atari ST and QL with the network). Without it, the kit's.
- `server` (optional, 2026-12-27): `{ "command": "python3 server/game_server.py", "port": 6540 }`. The
  server the project's clients talk to. It is the first line under the project in the view, with
  **Start** and **Stop**; a click shows its log (output channel "Retro Workbench: Server"). It is
  ready when its port answers on this computer. **Verify** starts it when it does not run, and stops
  it again afterwards. A server started elsewhere (a terminal) is used and never stopped, and closing
  VS Code stops the workbench's own. Optional: `dir` (where the command runs, default the project
  folder), `name`, `verify` (`false`: Verify leaves it alone), `readyMs` (how long to wait for the
  port, default 10000).
- `good` (optional, 2026-12-22): `{ "dir": "test/good", "ignore": ["^TIME "] }`. Where the shots
  kept as good are (default `.retroworkbench/good`, out of git; a folder of the project can be
  committed, so the whole team compares with the same screens), and text lines the comparison with
  them leaves out (regular expressions, case ignored: a clock, a counter).
- `compare` (optional, 2026-12-22): `{ "reference": "c64", "ignore": ["\\+ FUJINET$"] }`. Every
  machine's text screen (`shot.txt`) is compared with the reference machine's, word by word across
  line breaks (so 32, 40 and 80 columns compare), without case (the C64 shows lower case where the
  Apple shows upper case). Lines without two letters or digits in a row (map rows, borders) are
  left out, and so are lines matching an `ignore` pattern (a regular expression, case ignored: the
  machine's own name, a hero name, a clock). Each card in the shots panel says "same text", or how
  many of the words are the same with the lines missing and the lines only on that machine. A
  screen of question marks (the kit could not read an own font) shows as unreadable, an empty one
  as empty. It runs after **Verify** on more than one machine, and with **Compare text screens with
  the reference machine** on the shots there are. First real find (Retro Game Battle): the Apple II
  client said `TCP BUILD 3`, the others `BUILD 4`.

## Tests

```sh
tools/test.sh      # unit tests: kits, project file, command filling, runner, MCP client, panel
tools/itest.sh     # in a real VS Code: 4 machines built and shot, MCP against a running C64 emulator
RWB_INSPECT=chips tools/itest.sh   # the Chips panel and changed registers (also: chips_amiga, chips_c64, chips_st, chips_apple2, chips_pc, chips_ql, chips_zx, chips_ti, investigate, freeze, help)
RWB_INSPECT=updates tools/itest.sh # old kits and an old workbench go to newer versions (clones of its own; needs the network)
RWB_PROJECT=../../my-game tools/itest.sh   # a real project: every target built and shot
RWB_VSIX=../dist/retro-workbench-0.1.29.vsix tools/itest.sh   # the same on the installed package
tools/tour.sh ../docs/images/new   # the docs' screenshots, from real runs (see below)
```

`tools/tour.sh OUT_DIR` takes the screenshots in `docs/images/workbench-*.png` again (about two
minutes, needs ImageMagick's `import` and `xwininfo`): VS Code as an X11 window, first in a folder
that is not trusted (Restricted Mode), then trusted in a new empty folder: Get Started, New project
with four machines (its pick lists driven through VS Code's quick input commands), Verify all, and
the C64 inspector on the new program in a hidden emulator (`make mcp MCP_HIDDEN=1`). The steps
are in `test/integration/tour.js`; most pictures are cropped to the part that matters (crops for a
maximized window).

First real project (2026-12-17): Quest of the Four, eight clients (Atari XL, C64, Apple II, CPC,
Atari ST, PC, QL, ZX Spectrum), all built, shot and in the game against a local server; the Amiga
client, the ninth, followed on 2026-12-19. Second:
Retro Game Battle, four clients, each through the game menu to "WAITING FOR OPPONENT...".

No Node needed: `tools/node.sh` uses a `node` from the PATH, else the Node inside VS Code. The
integration test runs VS Code with its own settings and extension folders (yours are not touched),
needs the kits next to this repository (C64, Atari XL, Atari ST and QL set up, CPC for the
MCP-without-emulator step) and a desktop session; it opens a VS Code window for about five minutes (`RWB_STEPS="New project"`: only the steps with that name).

`RWB_INSPECT=1 RWB_PROJECT=folder tools/itest.sh WORK_DIR` runs the inspector on every machine of a
project, three hidden emulators at a time (about a minute); its `core/main.c` has to be
`test/integration/inspect_core.c`.

## Status

Version 0.1.29 (2027-01-01). Everything above works on Linux with all ten kits, the TI-99/4A's in the emulator only. On macOS (Apple Silicon)
the ten kits were set up with this version (2027-01-02), the editor's features tested with earlier ones; on Windows (WSL2)
the ten kits' setups, New project with a server, Verify, the inspector and the web links (2027-01-02). The upload to the
M4 card runs on a real CPC 6128 (2026-12-29). What is new and what is still open:
[docs/FEATURES.md](../docs/FEATURES.md).

## Licence

GPL-3.0-or-later, see [LICENSE](LICENSE).
