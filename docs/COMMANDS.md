# The common commands of the emulators

Every kit has a small MCP server (`tools/*_mcp.py`) in front of its emulator. The workbench's inspector and AI agents
such as Claude Code talk to these servers, never to an emulator directly. This page lists the names the servers
share. It is for anyone who changes a kit's server or adds a machine.

As of 2027-01-01, read from the ten running servers' own lists (`tools/list`). If this page and a server disagree, the server is right.

## Rules

1. **Use the common name** when a command does the same thing. If a server has another name today, it stays, so nothing breaks; a new server takes the
   common one.
2. **Leave out what the emulator cannot do.** The inspector looks at the list and greys out the button, with the reason.
3. **Commands only one machine needs** get a name of their own (`jobs`, `dos_memory`, `nmi`). They do not have to fit in here.
4. **Addresses are text**: `$2000` or `0x2000`. Most servers also take names from the program's symbols.
5. **A refusal is an error** (`isError`) that says what to do: "the Atari is running: pause first".

## On all ten machines

| Command | Arguments | What it does |
|---|---|---|
| `read_memory` | `addr`, `length` | a hex dump |
| `write_memory` | `addr`, `data` (hex: `A9 00`) | writes bytes. **PC and ZX: `hex` instead of `data`** |
| `breakpoint` | `action`: `add`, `remove`, `clear`, `list`; `addr` | stops before the instruction there. **Apple II and QL: `del` instead of `remove`** |
| `pause` | - | stops the machine |
| `step` | `count` | single instructions |
| `wait_for_stop` | `timeout_ms` | waits for a breakpoint or a step's end |
| `type_text` | `text` | types on the keyboard |
| `press_key` | `key` | one key; the names are in the command's description |
| `screenshot` | `path` | the picture; with `path` also as a file |

## Nearly everywhere

| Command | What it does | Different or missing |
|---|---|---|
| `registers` | the CPU's registers | CPC: `get_registers` |
| `continue` | lets the machine run on | Amiga, CPC: `resume` |
| `status` | running or stopped, and where | CPC: `emulator_status` |
| `quit` | ends the emulator | CPC: none |
| `disassemble` (`addr`, `count`) | machine code as text | PC: none |
| `reset` | the reset button | Atari XL, C64: none (`start_program` starts again). For a cold start: `cold` on Apple II and ST, `hard` on the Amiga, `kind` on the PC |
| `screen_text` | the text on the screen | QL, CPC: none, the inspector shows the screenshot |
| `run_frames` (`frames`) | runs for some pictures | ST: `wait` (`ms`), PC: `run_ms` (`ms`) |

## On some machines

| Command | Machines | Notes |
|---|---|---|
| step over a call | all | `step` with `mode: over` on Amiga, Apple II, Atari XL, C64, TI; with `over: true` on ST, PC, QL, ZX; `step_over` on the CPC |
| step out of a function | Amiga, Apple II, Atari XL, C64, CPC, TI | `step` with `mode: out`; `step_out` on the CPC |
| `start_program` (`break_at`) | Apple II, ST, Atari XL, C64, QL | starts the program and stops at `main`. PC: `run_program`, CPC: `load_file` |
| `load_labels` (`path`) | Apple II, Atari XL, C64 | the program's names. ST, QL, CPC: `load_symbols`; PC, ZX, TI: `load_map` |
| `joystick` (`direction`, `frames`) | Amiga, Apple II, Atari XL, C64, TI | fire: `fire: true` on Atari XL, C64 and TI |
| `set_register` (`name`, `value`) | Amiga, Apple II, Atari ST, Atari XL, C64, PC, QL, TI | only while stopped. CPC: `set_registers` with `regs`, several at once |
| stop when memory is written | all | `breakpoint` with `watch`, see below |
| `history` | Atari XL, C64, TI | the last instructions. Apple II: `trace` |
| `monitor` (`command`) | Apple II, Atari XL, C64 | the emulator's own commands. ST: `debug`, CPC: `api_command` |
| `wait_for_text` (`text`, `timeout_ms`) | Amiga, PC | waits until a text is on the screen |
| `freeze`, `restore` (`path`) | all but the CPC and the PC | the whole machine into a file and back |
| `chips` | all but the CPC | what was written into the hardware registers, with its meaning; the Amiga adds `by`: who wrote it last (`cpu` or `copper`), where, in which line, how often. A value in two registers has `address` and `last` (C64) |

**Stopping at memory:** `breakpoint` with `watch: "write:$D000"`, on all ten machines (since 2026-12-29). What else it takes:

| Machine | |
|---|---|
| Atari XL, C64, PC, ZX, CPC, TI | also `read:` and `access:`. TI: also a register of the picture chip, `write:R1`. ZX: also a port, `write:port $FE` |
| Apple II | also `read:`. At a soft switch that a read switches too, `write:` stops at both |
| Amiga, ST, QL | only `write:`. It stops *after* the value there has changed; `size` 1, 2 or 4 bytes, 4 without it (at an odd address 1), as a C `int` there has its low byte last. On the Amiga also a chip's register (`write:$DFF180`): every write counts, the copper's too. On the ST a register of the sound chip too, by its number (`write:R7`, `write:R0-R1`): it stops when the register is selected and when it is written |

Older forms of the same thing still work: `kind` on the Apple II, `watchpoint` on the CPC.

## What the inspector reads in the answers

The inspector understands the common names and `get_registers`, `resume`, `step_over` and `step_out`. In the answers it looks for:

- **`wait_for_stop`:** JSON. The machine stands still with `"stopped": true`, with `"state": "stopped"`, or with a `pc` and no `timeout` or `error`.
- **`registers`:** JSON with a `pc` (also inside `regs`), or text with `pc=20C1`.
- **`read_memory`:** lines with an address and hex bytes: `$2000: A9 00 8D ...`
- **`disassemble`:** lines with an address and the instruction: `$20C1: 8D 00 D0  STA $D000`, or JSON with `lines`.
- **`press_key`:** its description names the keys. The buttons Return, Space and Esc take their names from there.

The code: `capabilities` in [`src/inspector.js`](../extension/src/inspector.js) and
[`src/debugtext.js`](../extension/src/debugtext.js).

## A new machine

Start with the nine commands of the first table, `registers`, `continue`, `status` and `quit`. Then `disassemble`, `screen_text` and `load_labels`: with
them the inspector shows code with names and the text screen. Everything else can follow one by one.
The kit names its server in `retrokit.json` (key `mcp`, see [kits/](../kits/README.md)).
