# retrokit.json - the kit description format

Format 0.1 (2026-12-17) of the kit description file from [CONCEPT.md](../CONCEPT.md), section 3A.
Since 2026-12-17 every kit carries its own file as `retrokit.json` in its top folder - Atari XL
3201330, C64 9dec069, CPC 75d523e, Apple II 8ff6c22, Atari ST 4c0456d, PC 5d44c7f, QL c042821, ZX
Spectrum 25856d5 (the drafts that were here moved there, without their `since` fields: in the kit
itself every feature is there). Each file describes what the kit's Makefile does. This page is the
format and the notes from writing it; the files themselves live in the kits.

The 9th kit, **Commodore Amiga** (`development-kit-amiga-and-fujinet`, 2026-12-17, machine `amiga`),
carries its file from the start: FujiNet on the serial port (FujiBus to FujiNet-PC's RS232 build),
with the key core and an MCP server (`amiga`, `tools/amiga_mcp.py`).

Every path in a file is relative to the kit folder.

## The fields

**Required** (decision 3 in [CONCEPT.md](../CONCEPT.md), 2026-12-17): `retrokit`, `kit`, `machine`, `name`,
`setup`, `program` (`formats`, `give_as`), `commands` (`check`, `build`, `run`, `shot`), `shot` (`outputs`,
`shot_ms`). Everything else is optional. All eight kits' files have the required fields.

| Field | Meaning |
|---|---|
| `retrokit` | format version |
| `kit`, `machine`, `name` | repository name, machine name from NAMING.md, display name |
| `cpu`, `screen` | for the project: what the core may assume |
| `languages` | language id + the tool that builds it |
| `network` | hardware on the real machine, what emulates it, where the network library is |
| `emulator`, `roms` | emulator, and ROMs the user brings (with a fallback, if there is one) |
| `setup` | setup scripts, parts that can be rebuilt one by one |
| `program` | output formats, and **how a project hands its program to the kit** (`give_as`) |
| `commands` | the make calls, `check` first (is the kit ready?); `{file}`, `{ms}`, `{keys}` are filled in by the extension |
| `shot` | result files, frame rate, what `FRAMES` counts, key script commands and the key core (`key_core`), extra needs, clean-up |
| `mcp` | the MCP server: name, transport (stdio or http), how it starts |
| `ports` | make variables for ports, with defaults, so the extension can spot clashes |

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

10. **Setup for macOS only in four kits.** Atari XL, C64, CPC and Apple II have `setup-macos.sh`;
    Atari ST, PC, QL and ZX are Linux only so far (`setup.macos` is `null`).
11. **ROMs:** only the PC kit cannot start without ROMs the user brings (IBM AT BIOS); the Atari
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

