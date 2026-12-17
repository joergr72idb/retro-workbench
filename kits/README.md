# retrokit.json drafts

Draft 0.1 (2026-12-17) of the kit description file from [CONCEPT.md](../CONCEPT.md), section 3A, for
four kits: Atari XL, C64, CPC, Apple II. Each file describes what the kit's Makefile **already does today**.
Nothing here is in the kits yet; once the format is agreed, each file moves into its kit as
`retrokit.json`.

Every path in a file is relative to the kit folder.

## The fields

| Field | Meaning |
|---|---|
| `retrokit` | format version |
| `kit`, `machine`, `name` | repository name, machine name from NAMING.md, display name |
| `cpu`, `screen` | for the project: what the core may assume |
| `languages` | language id + the tool that builds it |
| `network` | hardware on the real machine, what emulates it, where the network library is |
| `emulator`, `roms` | emulator, and ROMs the user brings (with a fallback, if there is one) |
| `setup` | setup scripts, parts that can be rebuilt one by one, files that show the kit is ready |
| `program` | output formats, and **how a project hands its program to the kit** (`give_as`) |
| `commands` | the make calls; `{file}`, `{frames}`, `{keys}` are filled in by the extension |
| `shot` | result files, frame rate, what `FRAMES` counts, key script commands, extra needs, clean-up |
| `mcp` | the MCP server: name, transport (stdio or http), how it starts |
| `ports` | make variables for ports, with defaults, so the extension can spot clashes |

## What writing them showed

The kits agree on the make targets, but not on everything around them. These are the points to
decide before the format is fixed:

1. ~~**How a program gets into the kit differs.**~~ **Solved 2026-12-17:** all four kits take
   `PROGRAM=file` now (Atari 2dcc5bd, C64 2361821, CPC 55fa124, Apple II f1e1054). Before, it was
   `XEX=` (Atari), `PRG=` (C64), `DISK=` (Apple II), and on the CPC a copy into `m4sd/` by hand plus `CMD='RUN"NAME"'`; the CPC kit
   now does the copy and the `RUN"NAME"` itself. The old variables still work. `give_as` keeps the
   CPC kit's name rule (8 characters, `.BIN`/`.BAS`), which the extension can check before calling
   make.
2. **`FRAMES` means different things.** Atari: the whole run (atari800 stops at the end of the key
   script). C64: wall clock from the start. CPC: real time, counted from `CMD`. Apple II: emulated frames from
   power-on, and at **60** frames per second (the others: 50, PAL). Fine for people,
   confusing for a tool that runs the same test on all machines. Field `shot.frames_mean` records it.
3. **Key scripts are similar, not the same.** All have `wait`, `type`, `key`, `joy`. The Atari has
   `joy1` and key hold times. The C64 has `press` (keyboard matrix) and `joy1`. The CPC has
   `joy` only for joystick 0. The Apple II has `joy` (paddles as a joystick) and `button` instead of
   fire. A shared core set (`wait`, `type`, `key`, `joy`) works on all four; fire differs
   (`joy fire`, `joy DIR+fire`, Ctrl on the CPC, `button 0` on the Apple II).
4. **Shot results differ.** All write `build/shot.png`. The C64 also writes `shot.txt` (the text
   screen as text, very useful for automatic checks) and `shot.wav`. The Atari also writes the
   whole run as `shot.avi`. The Apple II writes `shot.txt`, `shot.wav` and FujiNet's log
   `shot.fujinet.log`.
5. **MCP servers differ in transport.** Atari, C64 and Apple II: own Python servers over
   stdio, after `make mcp`. CPC: the emulator's own server over HTTP on port 6129. The extension must support
   both.
6. **There is no setup check target.** CONCEPT.md's draft used `make check`; no kit has it. The
   drafts use `setup.ready_when` (files that exist once the setup ran) for now. A real
   `make check` in every kit would be better: it could also report missing ROMs or system tools
   (`ffmpeg` for the Atari shot, `sdcc` for the CPC).
7. **Clean-up after a shot differs.** C64 and CPC need a `make stop` afterwards (FujiNet-PC or the
   test web server keep running); the Atari kit stops its FujiNet-PC itself; the Apple II shot runs its FujiNet inside the shot
   program and needs nothing afterwards (`commands.stop` is `null`).
8. **The CPC shot needs a desktop session** (hidden emulator window); the Atari, C64 and Apple II
   shots run fully headless.
9. **Fixed ports:** the Apple II kit's ports (1985, 64001) cannot be changed, so only one Apple II
   run (shot, mcp or run) at a time; the other kits take their ports as make variables.

Points 2 and 6 are small Makefile changes in the kits as well, like point 1 was.
