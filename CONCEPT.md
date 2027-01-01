# Retro Workbench: one editor, many machines

*Concept, draft 1, 2026-12-17; decisions 1-9 made. The MVP is being built: [extension/](extension/README.md).*

## 1. The idea

A Visual Studio Code extension that is the one place to write software for retro computers:

1. Write the program once and get it running on a **first machine**, by hand or with an AI agent.
2. Tick **more machines** in a list.
3. For each one, get a **build, an emulator run, a screenshot and a test result**, without extra
   handwork per machine.
4. A new machine joins by **importing its toolchain kit**. The extension itself does not change.

## 2. Why this is realistic: what already exists

Most of the hard work is done. Over the last weeks we built eight development kits that all
behave the same way (a ninth, the Amiga, followed on 2026-12-17 with everything below from the start):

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
| Commodore Amiga | `development-kit-amiga-and-fujinet` | GCC (or vbcc) | FujiNet (serial port) |
| TI-99/4A (the tenth, 2027-01-01) | `development-kit-ti99-4a-and-tipi` | GCC 14 (TMS9900) | TIPI |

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

*All questions below are decided now: see section 8 (decisions 1-9). The name stays Retro Workbench.*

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
- One repository or one per part, public or private
  at first.

## 7. A first step (MVP)

Small enough to finish, big enough to tell whether it is worth more:

1. `retrokit.json` in **all eight kits** (decision 3). *Done 2026-12-17:* every kit has its own
   file; the format is described in [kits/](kits/README.md).
2. An extension that reads those files, runs `make check` per kit, shows the machine picker, runs
   `make` and `make shot` per machine and shows the screenshots in one panel, and connects to a
   running emulator through the kit's MCP server (decision 6). *First slice built 2026-12-17:*
   [extension/](extension/README.md) - all of this, plus a project file `retroworkbench.json`;
   unit tests and an integration test in a real VS Code pass.
3. Test projects: **Retro Game Battle** (four machines, hands-free test) and **Quest of the Four**
   (eight clients on one core). *Quest done 2026-12-17:* its `retroworkbench.json` lists all eight
   clients; the extension built and shot each one, and all eight joined a local server. The project
   file got an optional per-machine `shot.command` for clients that need a bridge or driver around
   the emulator (Atari ST, QL). *Retro Game Battle done 2026-12-17:* four clients, each built,
   shot with the menu keys in milliseconds and at "WAITING FOR OPPONENT..." on a local server.
   Both test projects work: MVP step 3 is done.

If that feels good in daily use, next would come:

- the machine layer header ([platform/](platform/README.md), draft 1) agreed, and the existing
  ports moved onto it;
- a project template for new software and "add machine" from a kit template; *started 2026-12-22:*
  decided with the user that the kits must work without the workbench, so each kit has
  `make new DIR=…` (its `template/`), and the workbench will only call it. All nine kits, the
  start subset of the machine layer (`rp_init`, `rp_clear`, `rp_print`, `rp_key`, `rp_wait_key`,
  `rp_exit`, and since 2026-12-28 `rp_text`, `rp_clock`, `rp_stick`, `rp_fire`,
  `rp_colour`, `rp_shape`, `rp_tone`); see [kits/](kits/README.md#new-projects-make-new-2026-12-22). The workbench's
  **New project** command (2026-12-22) calls the picked kits' `make new`, asks each
  `make -s program` and writes `retroworkbench.json`; a project far from the kits gets
  `make DEV=` builds and the kit folders in its `.vscode/settings.json`. Tested: nine machines from
  one command, built and shot by the integration test;
- the test and result table in the panel;
- a debug view on the MCP connection (breakpoints, memory) - AI stays outside (decision 7).

## 8. Decisions (2026-12-17)

1. **Who it is for:** first for the two of us, in daily use. The goal is the **retro community**: it
   will be public in the end. So from the start: English only, no names of private projects in
   the extension, kits that work from their public repositories, and Windows (WSL2) and macOS in
   mind even while it is built and tested on Linux.
2. **Languages:** **C and assembler.** C projects get the full model (shared core + machine layer,
   porting help). Assembler projects get build, run, shot, check and MCP per machine, but no
   porting: assembler is per CPU (6502, Z80, 68000, 8086).
3. **What makes a kit importable:** the **8 required fields** below; everything else in the drafts
   is optional. All eight kits have them now, so all eight are importable from the start.

   | Field | Required content |
   |---|---|
   | `retrokit` | the format version |
   | `kit` | the repository name |
   | `machine` | the machine name from NAMING.md |
   | `name` | the display name |
   | `setup` | the setup script(s) |
   | `program` | `formats` and `give_as` (today: `PROGRAM=`) |
   | `commands` | `check`, `build`, `run`, `shot` |
   | `shot` | `outputs` and `shot_ms` (today: `SHOT_MS=`) |

4. **The machine layer header:** drafted by Claude from the platform files of Retro Game Battle
   (four machines) and Quest of the Four (eight clients), for the two of us to review:
   [platform/](platform/README.md).
5. **Where the kits run:** **natively** - Linux, macOS (all nine kits since 2026-12-26), Windows through **WSL2**.
   No containers: the extension calls `make` in the kit folder.
6. **How the extension talks to the kits:** **make and MCP from the start.** `make` for check,
   build, run and shot; the kits' MCP servers for driving and debugging a running emulator (keys,
   screen, memory, breakpoints) in the first version already. So all eight MCP servers have to
   speak the same transport (decision 9).
7. **AI:** **not built in.** The extension is the dashboard; any agent (Claude Code or another) uses
   the same kits through `make` and MCP. No AI vendor is tied in.
8. **Licence and publishing:** **GPL-3.0**, like the kits' FujiNet parts, Retro Game Battle and Quest
   of the Four. The repository goes **public once the MVP works**. All eight kits are public
   (checked 2026-12-17), so the public extension finds all of them.
9. **Kit differences to remove** (changes in all eight kits, like `PROGRAM=`, `make check` and
   `SHOT_MS=` were):
   - **MCP over stdio everywhere:** a stdio bridge for the CPC kit, whose emulator speaks HTTP.
     *Done 2026-12-17.*
   - **`shot.txt` in every kit:** the text screen as plain text after `make shot` (missing in Atari
     XL, CPC, Atari ST, QL). *Done 2026-12-17.*
   - **`make shot` cleans up itself:** no `make stop` afterwards (C64, CPC). *Done 2026-12-17.*
   - **A common key script core:** `wait` (in milliseconds), `type`, `key` (RETURN, SPACE, ESC,
     cursor keys), `joy` (up, down, left, right, fire) with the same meaning in all eight key tools.
     *Done 2026-12-17:* `wait 500ms` is milliseconds everywhere, a bare `wait N` keeps each kit's
     old unit (decided: unit suffix, so older scripts keep working).
   All four kit differences of decision 9 are removed.

