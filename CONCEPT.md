# Retro Workbench: one editor, many machines

*Concept, draft 1, 2026-12-17. Working title. Nothing has been built yet; this is for discussion.*

## 1. The idea

A Visual Studio Code extension that is the one place to write software for retro computers:

1. Write the program once and get it running on a **first machine**, by hand or with an AI agent.
2. Tick **more machines** in a list.
3. For each one, get a **build, an emulator run, a screenshot and a test result**, without extra
   handwork per machine.
4. A new machine joins by **importing its toolchain kit**. The extension itself does not change.

## 2. Why this is realistic: what already exists

Most of the hard work is done. Over the last weeks we built eight development kits that all
behave the same way:

| Machine | Kit | Compiler | Network |
|---|---|---|---|
| Atari 400/800/XL/XE | `development-kit-atari-xl-and-fujinet` | cc65 | FujiNet |
| Commodore 64 | `development-kit-c64-and-fujinet` | cc65 | FujiNet |
| Apple II | `development-kit-apple2-and-fujinet` | cc65 | FujiNet |
| Amstrad/Schneider CPC | `development-kit-cpc-and-m4` | SDCC, RASM | M4 board |
| ZX Spectrum | `development-kit-zx-spectrum-and-spectranet` | z88dk | Spectranet |
| Atari ST | `development-kit-atari-st-and-sting` | GCC 13 (m68k) | STinG |
| Sinclair QL | `development-kit-ql-and-fujinet` | C68 | FujiNet |
| IBM PC/AT | `development-kit-pc-and-fujinet` | Open Watcom | FujiNet |

What they have in common:

- **The same make targets in every kit:** `make` (build), `make run` (emulator in a window),
  `make shot KEYS=...` (headless emulator run with scripted key presses, writes a screenshot),
  `make mcp` (an MCP server so an AI agent can drive the emulator: load, type, read the screen,
  set breakpoints).
- **TCP from every machine**, over different hardware (FujiNet, M4, Spectranet, STinG). The
  fujinet-lib network calls already exist on more than one of them.
- **Programs for many machines already exist and prove the model:** Retro Game Battle (4 machines)
  and Quest of the Four (8 clients) use **one shared C core** plus a **small machine layer per
  machine** (`platform.c`: screen, keys/joystick, network). The server address is a build
  setting (`make SERVER=... PORT=...`).
- **A test with nobody at the keyboard:** Retro Game Battle's `handsfree_test.sh` builds every
  client, plays a match against a bot in each emulator and prints PASS/FAIL per machine.

So the extension is mainly **a user interface over contracts that already exist**, not a new
toolchain.

## 3. The building blocks

### A. The toolchain kit (what gets "imported")

- Each kit gets a small description file, e.g. **`retrokit.json`**: machine, CPU, compiler,
  emulator, network path, output formats (`.xex`, `.d64`, `.dsk`, `.po`, `.tos`, ...), memory
  limits, and the commands for build / run / shot / mcp / setup check.
- **The Makefile stays the truth.** The JSON only describes it. That way every kit keeps working
  without VS Code: in a terminal, in CI, in a course.
- Importing a machine = clone the kit (or point to a folder); the extension reads `retrokit.json`
  and shows its status (installed, toolchain built, emulator found, ROMs present).

Draft of the file (to be agreed):

```json
{
  "machine": "c64",
  "name": "Commodore 64",
  "cpu": "6502",
  "languages": ["c", "asm"],
  "network": "fujinet",
  "outputs": ["prg", "d64"],
  "limits": { "ram_free": 38911, "screen": "40x25" },
  "commands": {
    "check": "make check",
    "build": "make",
    "run":   "make run",
    "shot":  "make shot KEYS={keys}",
    "mcp":   "make mcp"
  }
}
```

### B. The project (the software being written)

- The same layout as Retro Game Battle and Quest of the Four:
  `core/` (portable C for every machine) and `platforms/<machine>/` (the machine layer).
- A project file lists the target machines and per-machine settings (server address, player
  name, special limits).
- The extension compares the project's `platforms/` with the installed kits and shows: supported,
  not yet ported, kit missing.

### C. The extension (VS Code)

- **Sidebar:** installed kits with status; the project's target machines.
- **Machine picker:** checkboxes, then *build / run / screenshot / test* for all selected machines.
- **Results panel:** one row per machine: build OK?, size against the memory limit, the
  screenshot, test PASS/FAIL. (Basically the hands-free test table, as a view.)
- **Error lines:** one problem matcher per compiler (cc65, SDCC, z88dk, GCC, C68, Open Watcom), so
  a click on an error opens the right line.
- **Output:** disk images per machine, optionally copied to a TNFS share so real machines with a
  FujiNet can load them right away.

## 4. The workflow

1. **First machine.** Develop and test on one machine with its kit.
2. **Port.** Tick more machines. For each one without `platforms/<machine>/`:
   - create it from the kit's template, or
   - let an AI agent write it, with the existing ports as examples and the kit's MCP server as
     its test loop.
3. **Build matrix.** Build every selected machine; run screenshot and test.
4. **Ship.** Collect the disk images; copy them to the TNFS share or a release folder.

Step 2 is where most of the value is. AI-assisted porting works well here **because** the loop is
closed: build, run in the emulator, look at the screen through MCP, check, fix. Without that loop
an agent is guessing; with it, it can check its own work.

## 5. The most important design step: the machine layer API

The split between `core/` and `platforms/<machine>/` only works if the interface between them is
written down. Today it exists informally in the `platform.c` files of Retro Game Battle and Quest
of the Four. It should become a real header file, covering at least:

- **Screen:** size (40 or 80 columns, rows), characters, colours if available, clear / put / print.
- **Input:** keys, joystick, "any key", timing of polling.
- **Time:** a tick or delay that works on every machine.
- **Network:** open / read / write / close over TCP (fujinet-lib style), status.
- **Sound:** optional, beep at least.
- **Limits:** what the core may assume (memory, no floating point, `int` size).

This header is worth more than the extension itself: it makes ports predictable, by hand or by AI.

## 6. Open questions

**Who is it for?**
- Just the two of us, for trainees in a course, or for the retro community? That decides how much
  setup help, documentation and Windows support is needed.

**Which languages?**
- C only at first? The shared core idea works best in C. BASIC and assembler are per machine
  anyway; they could still use build / run / shot, just without porting.

**Where do the kits run?**
- Natively on Linux/macOS (works today), WSL2 on Windows (documented, not tested), or in a
  Dev Container / Docker image per kit? Docker would solve installing toolchains in one step, but
  emulator windows and sound are harder inside a container.

**How does the extension talk to the kits?**
- Only through `make` (simple, robust), or also through MCP (richer: start, load, press keys,
  read the screen)? Suggestion: `make` for everything first, MCP later for an interactive
  debugging view.

**How does AI fit in?**
- Option 1: not built in. Any agent (Claude Code or another) uses the same kits through MCP and
  the terminal; the extension is just the dashboard.
- Option 2: a built-in "port to machine X" command.
- Option 1 is much less work and ties the project to no AI vendor. Option 2 could come later.

**What makes a kit importable?**
- Minimum: setup check, build, headless shot, output path. Optional: run, MCP, test.

**Licences and ROMs**
- Emulator ROMs and system disks (Apple, IBM AT, ProDOS, ...) cannot be shipped. The kits already
  follow "bring your own ROMs"; the extension must only show where a ROM is missing.
- Licence for the extension: GPL-3 like the kits?

**Name and home**
- Name (Retro Workbench is a working title), one repository or one per part, public or private
  at first.

## 7. A first step (MVP)

Small enough to finish, big enough to tell whether it is worth more:

1. `retrokit.json` in three kits: **Atari XL, C64, CPC** (the best-tested ones, with real hardware
   behind them).
2. An extension that reads those files, shows the machine picker, runs `make` and `make shot` per
   machine and shows the screenshots in one panel.
3. Test project: **Retro Game Battle** (it already has the core/platform split and a hands-free
   test).

If that feels good in daily use, next would come:

- the machine layer header (section 5) as a real file, with the existing ports moved onto it;
- a project template for new software and "add machine" from a kit template;
- the test and result table in the panel;
- an MCP-based debug view, then help with AI porting.

## 8. What we should decide first

1. Who is it for (section 6, first question)?
2. C only for the start: yes or no?
3. The minimum `retrokit.json` fields.
4. Who drafts the machine layer header, from the existing `platform.c` files?
