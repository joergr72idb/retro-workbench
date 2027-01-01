# Retro Workbench

<p align="center"><img src="extension/media/banner.png" alt="Prompt &amp; Solder: vintage computing and networking - 8-bit and 16-bit, MCP servers, retro hardware. It was all already there - just recombined while sucking a lot of energy!"></p>

> **Made with AI:** most of this project was built together with Claude, Anthropic's AI assistant:
> much of the code, the documentation and the texts. The idea, the testing and the decisions about
> what goes in are mine. If you'd rather not spend your time on AI-assisted work, that's completely
> fine - thanks for stopping by!

A Visual Studio Code extension for writing software for retro computers: one project, built for
up to ten machines, each one run in its emulator and screenshotted, all screens side by side.
The development kits do the work (compilers, emulators, network emulation, headless screenshots,
MCP servers); the workbench drives them. A new machine joins a project by importing its kit.

What it does today, and what not yet: [docs/FEATURES.md](docs/FEATURES.md).

## What it checks for you

**Verify** builds the program for every machine of the project, runs each one in its emulator and
takes a screenshot. When you change shared code or port to another machine, it shows what broke:

- **Did the screen change?** *Keep as good* keeps a machine's shot; every later one is compared with
  it, the picture pixel by pixel and the text line by line. Commit the good shots and the whole team
  compares with the same screens.
- **Do all machines show the same text?** The text screens are compared with a reference machine's,
  whether they are 32, 40 or 80 columns wide.
- **Does it still fit?** After each build the program's size is checked against the machine's
  memory: a warning above 90 %, a failed build above 100 %. One table shows size, free memory and
  warnings for all machines.
- **What is the program doing?** The inspector stops it in the emulator and shows the code with your
  own names, the variables you watch, and the C function it stands in.
- **What did the compiler say?** Errors and warnings of every machine are in the Problems view.

How to use them, task by task, from the first program to the real machine: **[the handbook](docs/HANDBOOK.md)**.
Every button and setting: the [reference](extension/README.md).

## Getting it

- **The quick way:** `get-workbench.sh` from
  [retro-getting-started](https://github.com/joergr72idb/retro-getting-started) gets an own,
  portable VS Code, installs the workbench from the newest release and starts it. That repository
  also has the guide for newcomers and `get-kits.sh`.
- **By hand:** the `.vsix` from the [releases](https://github.com/joergr72idb/retro-workbench/releases),
  `code --install-extension retro-workbench-*.vsix`. Details, and how to build it yourself:
  [INSTALL.md](INSTALL.md).

Tested on Linux and macOS (Apple Silicon): the workbench and nine kits; the tenth, for the
TI-99/4A, is new and runs on Linux only. Windows (WSL2) is partly
tested (2026-12-26): `get-workbench.sh` installs the workbench into the Windows VS Code, which opens
it on the Ubuntu side (**WSL: Ubuntu**); Get kits clones the kits at their newest tags, and the
setups of seven kits ran through there (Atari XL, Atari ST, Amiga, Apple II, C64, CPC, ZX Spectrum), on
a Windows 11 Insider build. New project, Verify and Run in the workbench on WSL are next.

Network in new projects (`rp_net.h`): tested on a real Atari XL, C64 and CPC (2026-12-29). A real PC (ThinkPad 390E,
DOS) is on the network too, with a [self-built serial FujiNet](https://github.com/joergr72idb/poorman-fujinet-rs232) and
Quest of the Four (2026-12-30). The other six machines: in the emulators only.

## More

- [CONCEPT.md](CONCEPT.md) - how it was designed, and why.
- A talk about it: [docs/slides/](docs/slides/README.md), 17 slides, as PDF and PowerPoint with speaker notes.
- The kit description format (`retrokit.json`, in every kit): [kits/](kits/README.md).
- The emulators' common commands (MCP), for changing a kit or adding a machine: [docs/COMMANDS.md](docs/COMMANDS.md).
- The extension itself: [extension/](extension/README.md).
- With an AI assistant: [docs/howto-claude-code.md](docs/howto-claude-code.md) - Claude Code in VS
  Code writes a network program (the weather in Celle over TCP) for one machine, the workbench
  builds and shoots it, Claude ports it to the other eight.

## The kits

Ten development kits, one per machine, all with the same make targets (`make`, `make run`,
`make shot`, `make mcp`, `make check`) and a `retrokit.json` the extension reads:

| Machine | Kit | Compiler | Network |
|---|---|---|---|
| Atari 400/800/XL/XE | [development-kit-atari-xl-and-fujinet](https://github.com/joergr72idb/development-kit-atari-xl-and-fujinet) | cc65 | FujiNet |
| Commodore 64 | [development-kit-c64-and-fujinet](https://github.com/joergr72idb/development-kit-c64-and-fujinet) | cc65 | FujiNet |
| Apple II | [development-kit-apple2-and-fujinet](https://github.com/joergr72idb/development-kit-apple2-and-fujinet) | cc65 | FujiNet |
| Amstrad/Schneider CPC | [development-kit-cpc-and-m4](https://github.com/joergr72idb/development-kit-cpc-and-m4) | SDCC, RASM | M4 board |
| ZX Spectrum | [development-kit-zx-spectrum-and-spectranet](https://github.com/joergr72idb/development-kit-zx-spectrum-and-spectranet) | z88dk | Spectranet |
| Atari ST | [development-kit-atari-st-and-sting](https://github.com/joergr72idb/development-kit-atari-st-and-sting) | GCC 13 (m68k) | STinG |
| Sinclair QL | [development-kit-ql-and-fujinet](https://github.com/joergr72idb/development-kit-ql-and-fujinet) | C68, GNU as | FujiNet, emulator only ([fujinet-ql](https://github.com/joergr72idb/fujinet-ql), unofficial) |
| IBM PC/AT | [development-kit-pc-and-fujinet](https://github.com/joergr72idb/development-kit-pc-and-fujinet) | Open Watcom | FujiNet |
| Commodore Amiga | [development-kit-amiga-and-fujinet](https://github.com/joergr72idb/development-kit-amiga-and-fujinet) | GCC 6.5 from amiga-gcc (vbcc optional on Linux) | FujiNet (serial port) |
| TI-99/4A with 32K | [development-kit-ti99-4a-and-tipi](https://github.com/joergr72idb/development-kit-ti99-4a-and-tipi) | GCC 14 (TMS9900) | TIPI; emulator only so far, Linux only |

## Thanks

The workbench is a thin layer; the work it shows is other people's:

- [Visual Studio Code](https://code.visualstudio.com/) and its open source base
  [Code - OSS](https://github.com/microsoft/vscode) (Microsoft and contributors): the editor, its extension
  API, and the Electron runtime the tests run on.
- The [Model Context Protocol](https://modelcontextprotocol.io/) and its community: how the kits' emulators
  talk to AI agents and to the workbench's inspector.
- [FujiNet](https://fujinet.online/) - Thomas Cherryhomes and the whole FujiNet community - and the other
  network cards the kits use: Duke's [M4 board](https://github.com/M4Duke/M4examples), Dylan Smith's
  [Spectranet](https://github.com/spectrumero/spectranet), [STinG](https://github.com/th-otto/STinG) by
  Peter Rottengatter and Ronald Andersson, and Matthew Splett's [TIPI](https://github.com/jedimatt42/tipi).
- Every compiler, emulator and tool inside the ten kits: each kit's README has a "Built on the work of
  others" section, and the workbench shows the same list (`credits` in `retrokit.json`) on every machine's card.

## Example

![Quest of the Four in VS Code: nine machines built, shot and in the game](examples/vscode-quest-of-the-four.png)

*Quest of the Four in VS Code: nine machines (Atari XL, C64, Apple II, CPC, Atari ST, PC, QL, ZX
Spectrum, Amiga) built and shot from one project file, all nine in the game against a local server
(2026-12-27). More in [examples/](examples/README.md).*
