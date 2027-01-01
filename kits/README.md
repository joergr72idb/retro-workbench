# retrokit.json - the kit description format

Format 0.1 (2026-12-17) of the kit description file from [CONCEPT.md](../CONCEPT.md), section 3A.
Since 2026-12-17 every kit carries its own file as `retrokit.json` in its top folder - Atari XL
3201330, C64 9dec069, CPC 75d523e, Apple II 8ff6c22, Atari ST 4c0456d, PC 5d44c7f, QL c042821, ZX
Spectrum 25856d5 (the drafts that were here moved there, without their `since` fields: in the kit
itself every feature is there). Each file describes what the kit's Makefile does. This page is the
format and the notes from writing it; the files themselves live in the kits.

The 9th kit, **Commodore Amiga** (`development-kit-amiga-and-fujinet`, 2026-12-17, machine `amiga`),
carries its file from the start: FujiNet on the serial port (FujiBus to FujiNet-PC's RS232 build),
with the key core and an MCP server (`amiga`, `tools/amiga_mcp.py`). The 10th, the **TI-99/4A** (`development-kit-ti99-4a-and-tipi`,
2027-01-01, machine `ti99-4a`), too: TIPI in MAME, and an MCP server (`tools/ti_mcp.py`).

Every path in a file is relative to the kit folder.

## The fields

**Required** (decision 3 in [CONCEPT.md](../CONCEPT.md), 2026-12-17): `retrokit`, `kit`, `machine`, `name`,
`setup`, `program` (`formats`, `give_as`), `commands` (`check`, `build`, `run`, `shot`), `shot` (`outputs`,
`shot_ms`). Everything else is optional. All ten kits' files have the required fields.

| Field | Meaning |
|---|---|
| `retrokit` | format version |
| `kit`, `machine`, `name` | repository name, machine name from NAMING.md, display name |
| `cpu`, `screen` | for the project: what the core may assume |
| `languages` | language id + the tool that builds it |
| `network` | hardware on the real machine, what emulates it, where the network library is |
| `emulator`, `roms` | emulator, and ROMs the user brings (with a fallback, if there is one) |
| `vendor` | who made the machine (2026-12-22): `Atari`, `Commodore`, `Apple`, `Amstrad`, `Sinclair`, `IBM`, `Texas Instruments` (`texasinstruments.svg`); the workbench shows that vendor's sign in its list (`extension/media/vendors/<vendor>.svg`) |
| `credits` | the projects the kit is built on (2026-12-22): `[{ "name", "by", "role", "url" }]`, `url` optional - the main ones from the README's thank-you section; the workbench shows them under every shot of the machine, because the work is theirs |
| `setup` | setup scripts, parts that can be rebuilt one by one |
| `program` | output formats, and **how a project hands its program to the kit** (`give_as`) |
| `commands` | the make calls, `check` first (is the kit ready?); `{file}`, `{ms}`, `{keys}`, `{image}`, `{dir}`, `{name}` are filled in by the extension; `ports` (optional, 2026-12-22): can `make shot` start? exit 0, or 1 with what holds its ports; `versions` (optional, 2026-12-22): `make -s versions`, what the kit has built here, one `name: version` line per part (`tools/versions.sh`, the same file in every kit, a copy of `kits/tools/versions.sh`) |
| `shot` | result files, frame rate, what `FRAMES` counts, `shot_ms.keys_add` (optional, 2026-12-29: `true` when the key script's time comes on top of `SHOT_MS`), key script commands and the key core (`key_core`), extra needs, clean-up |
| `mcp` | the MCP server: name, transport (stdio or http), how it starts; `type` = what to type at the prompt to start the program after `make mcp`, where that does not happen by itself (`{file}` = the program file's name, `{NAME}` = without extension, in capitals) |
| `ports` | make variables for ports, with defaults, so the extension can spot clashes |
| `web` | pages and folders of a running machine (2026-12-22), optional: `[{ "what", "url" }]` or `[{ "what", "folder" }]`. `url` only `http://127.0.0.1` or `http://localhost`, `{NAME}` = the default of `ports.NAME` (e.g. `http://127.0.0.1:{WEB_PORT}/`, the FujiNet-PC web UI); `folder` a path inside the kit (the CPC's `m4sd`). The workbench shows a page as running while its port answers and opens it in the default browser; a wrong entry is skipped and reported, never stops the kit |
| `template` | what `commands.new` (`make new DIR={dir} NAME={name}`) writes (2026-12-22): `core` and `machine` (the kit's template folders), `creates` (the machine's folder in the project, e.g. `platforms/c64`), `program` (run there: prints the program's path), `shot_ms` (optional, 2026-12-29: how long this machine takes until a new project's program is up, when 8 seconds are not enough), `note`; required with `commands.new` |
| `disk` | the disk image `commands.disk` writes (2026-12-22): `format`, `extension` (required with `commands.disk`), `boots` (does it start the program by itself), `note` (how to start it, which tool writes it) |
| `memory` | how much memory a built program may use (2026-12-22): `read` names how the extension finds the program's size, `areas` the limits, each with its source in `note` (below) |

### `memory`

```json
"memory": {
  "read": "cc65-map",
  "areas": [ { "name": "RAM", "start": "0x2000", "end": "0xBC20", "note": "where the limit comes from" } ]
}
```

An area is an address range (`start`, `end` = the first address the program may not use) or a
`size` in bytes. `read` is one of:

| `read` | reads | the program's size | kits |
|---|---|---|---|
| `cc65-map` | the ld65 map (`-m`) | highest segment end + `__STACKSIZE__` | Atari XL, C64, Apple II |
| `sdcc-map` | the sdldz80 map | `s__STACK` + `l__STACK` | CPC |
| `z88dk-map` | the z88dk map (`-m`) | `__BSS_END_tail` | ZX Spectrum |
| `watcom-map` | the wlink map (`option map`) | `code` = CODE class segments, `data` = DGROUP | PC |
| `ld-map` | the map of GNU ld (`-Map`), from release 0.1.29 on | the area's `sections` together; `at`: only for programs whose `.text` begins there | TI-99/4A |
| `tos-header` | the program | text + data + BSS from the TOS header | Atari ST |
| `hunk-header` | the program | all hunks from the hunk header | Amiga |
| `qdos-xtcc` | the program | code + the C68 dataspace (XTcc trailer) | QL |

The 8-bit kits and the PC read the map, because it knows BSS and the stack, which the file does not
hold. The 16-bit kits' executables carry the same numbers in their headers, so their projects need
no map. The extension finds a map through `"map"` in `retroworkbench.json`, else beside the program
(same name, `.map`), else as the only `.map` below the machine's folder. Above 90 % of an area it
warns, above 100 % the build fails.

The limits, as the kits set them: Atari XL $2000-$BC20 (GR.0 display list with BASIC off, Das ATARI
Profibuch p.110), C64 $0801-$D000 (C64 Programmer's Reference Guide p.127), Apple II $2000-$BF00
(ProDOS global page, Inside the Apple IIe p.37), CPC &4000-&A5F7 (HIMEM with the M4 ROM), ZX
Spectrum $8000-$FF58 (z88dk's `CLEAR 32767` loader, UDGs at $FF58), PC 64 KB code + 64 KB data
(small model), Atari ST 1 MB (Hatari), Amiga 1 MB (FS-UAE's A500: 512 KB chip + 512 KB slow), QL
768 KB (sQLux RAMTOP 896). The 16-bit limits are the whole RAM: the operating system uses part of it.

## What writing them showed

The kits agree on the make targets, but not on everything around them. These are the points to
decide before the format is fixed:

1. ~~**How a program gets into the kit differs.**~~ **Solved 2026-12-17:** all eight kits take
   `PROGRAM=file` now (Atari XL 2dcc5bd, C64 2361821, CPC 55fa124, Apple II f1e1054, Atari ST 9d8ba98,
   PC 96d5c41, QL 2fd5a67, ZX Spectrum 5e5b6c0). Before, it was `XEX=` (Atari XL), `PRG=` (C64),
   `DISK=` (Apple II, PC), `TAP=` (ZX), a name on drive C (`PRG=`, Atari ST), a folder plus a name
   (`DIR=`, `PROG=`, QL), and on the CPC a copy into `m4sd/` by hand plus `CMD='RUN"NAME"'`. The CPC
   and Atari ST kits now copy the file themselves; the QL kit maps its folder and starts it. The old variables still work. `give_as` keeps the
   CPC and Atari ST name rules (8 characters, `.BIN`/`.BAS` or `.TOS`/`.PRG`), which the extension can check before calling
   make.
2. **`FRAMES` means different things - or does not exist.** **Partly solved 2026-12-17:** all eight
   kits take `SHOT_MS=ms`, how long `make shot` runs in milliseconds (Atari XL 6a10503, C64 037c309,
   CPC ce72fcb, Apple II c986ee1, Atari ST 994bd61, PC 46d3f6a, QL bdd6f4d, ZX Spectrum 6276f0c);
   each kit converts it (`shot.shot_ms.becomes`). Still different: the starting point (below), and
   `wait N` inside `KEYS`. Before: Atari: the whole run (atari800 stops at the end of the key
   script). C64: wall clock from the start. CPC: real time, counted from `CMD`. Apple II: emulated frames from
   power-on, and at **60** frames per second (the others: 50, PAL). QL: emulated frames from power-on.
   ZX Spectrum: emulated frames *after the tape has loaded*. Atari ST: no frames at all, `SECONDS`
   of wall clock. PC: no frames either; the run waits for the DOS prompt, and time is moved on
   inside `KEYS` (`step MS`, `until MS TEXT`). A common unit (milliseconds from the program start?)
   would need a change in five kits. Fine for people,
   confusing for a tool that runs the same test on all machines. Field `shot.frames_mean` records it.
3. ~~**Key scripts are similar, not the same.**~~ **Solved 2026-12-17 (decision 9):** all eight kits
   understand the core `wait Nms` (milliseconds), `type TEXT` (`\n` = Return), `key NAME` (at least
   RETURN ENTER SPACE ESC UP DOWN LEFT RIGHT), `joy DIR` (up down left right fire). A bare `wait N`
   keeps each kit's old unit (frames; ms on the PC and ST), so older scripts still run. Machines
   without a joystick in the kit map `joy` to keys (PC and ST: cursor keys and Space, ZX: a cursor
   joystick 5 6 7 8 / 0, QL: CTL1 = cursor keys and SPACE); the Apple II's fire is button 0. Extras
   stay per kit (`joy1`, `press`, `button`, `shot`, `nmi`, `until`, ...) - field `shot.key_core`.
   Kits: Atari XL f3023f8, C64 01d00bb, CPC a3d91c8, Apple II cbe5c1f, Atari ST a227157 (new script
   player; the old form still works), PC aeeb844, QL 6aa17e0, ZX Spectrum 8c55b1c.
4. **Shot results differ.** *Partly solved 2026-12-17 (decision 9):* every kit writes `build/shot.png`
   and `build/shot.txt` (the text screen as plain text: ASCII, inverse as normal, graphics as `#`).
   Atari XL (bcf8b31) reads it from memory (the display list), CPC (a526dc0), Atari ST (4e807a6)
   and QL (02e39f0) from the screenshot with the machine's ROM font, as their screens are bitmaps;
   the ST reads only the text console's grid (GEM text: `#`). Still different: the extras - the C64
   writes `shot.wav`, the Atari the whole run as `shot.avi`, the Apple II `shot.wav` and FujiNet's log
   `shot.fujinet.log`, the ZX Spectrum `shot.scr`.
5. ~~**MCP servers differ in transport.**~~ **Solved 2026-12-17 (decision 9):** all kits speak MCP over stdio.
   The CPC kit's `tools/cpc_mcp.py` (CPC e1c43d9) bridges to the emulator's own server over HTTP on port
   6129; it starts without the emulator and asks for `make mcp`. The extension needs only stdio.
6. ~~**There is no setup check target.**~~ **Solved 2026-12-17:** all eight kits have `make check`
   (Atari XL 9150afd, C64 19ccd34, CPC 08523d1, Apple II 3f8aff2, Atari ST c9c1898, PC 0d0cda7,
   QL 09f6faa, ZX Spectrum f5db122). It lists every tool, ROM and system program as `ok`, `MISSING`
   (with the command that fixes it) or `optional`, and fails when something required is missing.
   The files call it as `commands.check`; `setup.ready_when` is gone.
7. ~~**Clean-up after a shot differs.**~~ **Solved 2026-12-17 (decision 9):** `make shot` cleans up itself in
   every kit (`shot.after` is `null` everywhere). The C64 shot (C64 41c1b71) stops the FujiNet-PC it started, the CPC
   shot (CPC e1c43d9) the test web server; one that was running before keeps running. Checked with RGB's
   hands-free test (normal and `--b2b`, all PASS) and the Quest clients.
8. **The CPC shot needs a desktop session** (hidden emulator window); the Atari, C64 and Apple II
   shots run fully headless.
9. **Fixed ports:** the Apple II kit's ports (1985, 64001) and the PC kit's (1987, 8012, 12345) cannot
   be changed, so only one run of each at a time; the Atari XL, C64 and CPC kits take their ports as
   make variables.

10. **Setup for macOS in all nine kits** (since 2026-12-26: Atari ST, PC, QL, ZX and Amiga followed
    the first four). The Amiga kit builds GCC 6.5 from amiga-gcc on both systems since `v1.3`
    (vbcc is optional on Linux and has no macOS build). `setup.macos` may still be `null` in a new kit, as in the TI-99/4A's.
11. **ROMs:** the PC kit (IBM AT BIOS) and the TI-99/4A kit (console ROM and GROMs) cannot start without ROMs the user brings; the Atari
    XL and Atari ST kits fall back to free ROMs (AltirraOS, EmuTOS).
12. **Network:** the QL kit has none yet (`network.hardware` is `none yet`): an extension must not
    offer network features for it.

Point 2 is solved for the run length; a common starting point and milliseconds inside `KEYS` would
need changes in the kits' key tools (the QL's inside sQLux), so they stay open.

## Tested with real projects (2026-12-17)

Two programs drove the kits through the common variables, on this computer (Linux):

| Machine | Retro Game Battle: hands-free test, `PROGRAM=` + `SHOT_MS=` | Quest of the Four: `make shot`, `PROGRAM=` (5 clients) + `SHOT_MS` |
|---|---|---|
| Atari XL | PASS, PASS (normal, back-to-back) | client start screen |
| C64 | PASS, PASS | client start screen |
| CPC | PASS, PASS | client start screen |
| Apple II | PASS, PASS | client start screen |
| PC | - | client start screen |
| Atari ST | - | client start screen (the client converts `SHOT_MS` itself) |
| QL | - | game screen with its own test server (converts `SHOT_MS` itself) |
| ZX Spectrum | - | client start screen (converts `SHOT_MS` itself) |

The hands-free test plays a match against a bot on every machine and checks the server log (moves
arrived, the match ended). Quest's shots only check that each client starts: no Quest server was
running, so all but the QL show "no connection". Retro Game Battle a35bdf0/82094c8, Quest of the
Four 08a523c/94782bc.

## Disk images (2026-12-22)

Every kit has `make disk PROGRAM=file IMAGE=file` (`commands.disk`, `{image}` = where the image goes;
`IMAGE` and not `DISK`, because the Apple II and PC kits already use `DISK=` for the image they run).
Without `IMAGE` the kits write it beside the program. A program that is an image already is copied.

| Kit | `disk.format` | Boots by itself | Written by |
|---|---|---|---|
| Atari XL | `atr` (single density) | yes: MyPicoDos 4.06 autorun | AtariSIO's `dir2atr` (setup part `dir2atr`, GPL-2) |
| C64 | `d64` | no: `LOAD"NAME",8,1` | VICE's `c1541` |
| Apple II | `po` | yes: ProDOS starts `NAME.SYSTEM` | cadius + ProDOS |
| CPC | `dsk` (DATA) | no: `\|DISC`, `RUN"NAME"` | iDSK |
| ZX Spectrum | `tap` | yes (`LOAD ""`) | nothing: the tape file is the image |
| Atari ST | `st` (720 KB) | no: start it from the desktop | mtools |
| Sinclair QL | `img` (QL5A, 720 KB) | yes: a `BOOT` file, `EXEC_W flp1_NAME` | qltools (setup part `qltools`) |
| IBM PC/AT | `img` (1.2 MB) | no: `B:`, `NAME` | mtools |
| Amiga | `adf` (880 KB OFS) | yes: `S/Startup-Sequence` | the kit's `tools/mkadf.py` |

Each was tested in its kit's emulator: the image booted, or the program was started from it.

## New projects: `make new` (2026-12-22)

A kit with `commands.new` writes a C project that builds, runs and shoots at once, without the
workbench: `make new DIR=../my-game` gives `my-game/core/` (the program, `main.c`, and
`retro_platform.h`: the start subset of the machine layer, [platform/](../platform/README.md)) and
`my-game/platforms/<machine>/` (`platform.c`, `platform.h`, `Makefile` with make, run, shot, disk,
clean, program). A second kit's `make new` adds its machine and keeps the files already in `core/`.

`core/` is the same in every kit: the master copy is [template/core/](../template/core/) here,
`tools/sync-template.sh` copies it into the kits, and a unit test fails when a kit's copy differs.
The kits keep their own copy so that each one works alone.

| Kit | Machine folder | Program | Notes |
|---|---|---|---|
| C64 | `platforms/c64` | `NAME.prg` | upper/lower case set (cc65's PETSCII literals; letter keys too), scrolls by hand; screen at `$CC00`, characters under the KERNAL |
| CPC | `platforms/cpc` | `NAME.BIN` (capitals, 8 characters) | `rp_exit` waits for a key (a `RUN` binary restarts the CPC when it returns); stick moves dropped, fire = X/Z |
| Atari XL | `platforms/atari-xl` | `NAME.xex` | scrolls by hand (cc65 wraps to the top); `rp_exit` waits for a key (no DOS) |
| Apple II | `platforms/apple2` | `NAME.po` (ProDOS boot disk, from `build/NAME.SYSTEM` by the kit's `make disk`) | scrolls by hand; `rp_exit` waits for a key (ProDOS clears the screen); the `.po` holds ProDOS: never commit it |
| PC | `platforms/pc` | `NAME.img` (1.2 MB, `AUTORUN.BAT` starts `NAME.EXE`) | DOS text, BIOS keys; 80 columns |
| Atari ST | `platforms/atari-st` | `build/NAME.TOS` (capitals, 8 characters) | TOS console (VT52), BIOS keys; `rp_exit` waits for a key (the desktop draws over the screen) |
| QL | `platforms/ql` | `build/ql/NAME` | a C68 console window, 60 x 25 |
| ZX Spectrum | `platforms/zx-spectrum` | `NAME.tap` | text through the ROM's RST 16 (z88dk's `fputc_cons_rom_rst`: 32 columns, readable in `shot.txt`; z88dk's own console uses a 64-column font); EDIT = ESC (BREAK arrives as a space) |
| Amiga | `platforms/amiga` | `build/NAME` | a screen of its own, 80 x 25 (Kickstart 2.0); `rp_exit` waits for a key (the screen goes away) |
| TI-99/4A | `platforms/ti99-4a` | `NAME1` (an EA5 program file, capitals; `NAME2`, ... beside it when it is bigger than 8 KB) | 32 x 24; at most 128 different coloured or own characters on the screen at a time |

Joystick (`rp_stick`, `rp_fire`): C64 port 2, CPC joystick 0, Atari XL port 1, Apple II paddles 0/1 +
button 0, Atari ST joystick port, Amiga port 2, TI joystick 1, QL CTL1 (wired to the cursor keys and SPACE), PC game
port or the cursor keys and SPACE held, ZX Spectrum Kempston or the keys 5 6 7 8 and 0. On the last
three those keys are also typed.

Checked on all nine: a fresh project built, shot with keys (hello, a star per key, BYE), its disk
image written; the key codes with a test core (cursor keys, delete, escape, a, A, return: the same
codes everywhere; the CPC's cursor keys from the 6128 OS ROM's key table, since the emulator's arrow
keys are the joystick); and all nine machines of one project built and shot by the workbench's
integration test (`RWB_PROJECT`). The kits' key scripts name the delete key differently (`DEL`,
`DELETE`, `BACKSPACE`, ZX `caps+0`): not unified yet.

## Port check: `make ports` (2026-12-22)

`make ports` (`commands.ports`) answers before a shot: can it start? Exit 0, or 1 with a line per
program that is in the way (pid and command line). The workbench runs it for every machine before
Verify, all at once, and asks what to do when one fails; without the workbench it is a plain make
target. The kits know which of their own helpers a shot uses again (a FujiNet-PC that runs, the
test web server): those are fine.

Most kits use `tools/portcheck.py`, a copy of the workbench's `kits/tools/portcheck.py` (a unit
test checks the copies): it binds each port on 127.0.0.1 and all addresses, names the holders
through `ss` (Linux) or `lsof` (macOS), allows holders matching `--own`, and refuses running
processes matching `--refuse` (an emulator whose files the shot would share).

| Kit | Checks | Found when writing it |
|---|---|---|
| CPC | command API 6128, test web server 8765 (own allowed) | the shot refused a busy 6128 itself (the inspector's `make mcp` holds it), but only once Verify got there |
| C64 | the kit's `tools/check-ports` with `vice` (web and NetIEC port, own FujiNet-PC allowed, no second VICE on it), the VICE monitor 6520 | `make stop` left the inspector's VICE running: now it stops the kit's VICE too |
| Atari XL | the kit's `tools/check-ports` (web port, NetSIO: no other atari800) | as the shot itself checks |
| Apple II | 1985 and 64001, fixed | the shot refused them itself, late |
| PC | this kit's 86Box must not run; BoIP 1987 and the web page 8012 (own FujiNet-PC allowed) | a shot next to a running AT **succeeded**: both ATs shared FujiNet-PC's one connection and the automation socket |
| Amiga | this kit's FS-UAE must not run; FujiNet-PC's web port 8016, the test web server 6816 (own allowed) | a shot next to a running FS-UAE **succeeded**, its Amiga found no FujiNet: both share the serial cable `build/pty/` |

The ST, QL and ZX Spectrum shots open no ports: no `make ports`, they count as free. The CPC and C64
kits' `make stop` end their own emulators now (anchored to the start of the command line, so a
shell that only names the emulator, such as a running shot's, is not hit); the Atari XL kit's
does not, since its `make mcp` calls `make stop` to restart FujiNet-PC under a running emulator.

