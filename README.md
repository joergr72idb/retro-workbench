# Retro Workbench

<p align="center"><img src="extension/media/banner.png" alt="Prompt &amp; Solder: vintage computing and networking - 8-bit and 16-bit, MCP servers, retro hardware. It was all already there - just recombined while sucking a lot of energy!"></p>

Idea for a Visual Studio Code extension: one place to write software for retro computers, build it
for many machines from one source, and add new machines by importing their development kits.

Status: **concept agreed, MVP being built** (first slice of the extension works on Linux). Read [CONCEPT.md](CONCEPT.md).
The kit description format (`retrokit.json`, in every kit since 2026-12-17): [kits/](kits/README.md).

The VS Code extension (MVP, first slice 2026-12-17): [extension/](extension/README.md).

Setting it up: [INSTALL.md](INSTALL.md).

With an AI assistant: [docs/howto-claude-code.md](docs/howto-claude-code.md) - Claude Code in VS Code
writes a network program (the weather in Celle over TCP) for one machine, the workbench builds and
shoots it, Claude ports it to the other eight.

## The kits

Nine development kits, one per machine, all with the same make targets (`make`, `make run`,
`make shot`, `make mcp`, `make check`) and a `retrokit.json` the extension reads:

| Machine | Kit | Compiler | Network |
|---|---|---|---|
| Atari 400/800/XL/XE | [development-kit-atari-xl-and-fujinet](https://github.com/joergr72idb/development-kit-atari-xl-and-fujinet) | cc65 | FujiNet |
| Commodore 64 | [development-kit-c64-and-fujinet](https://github.com/joergr72idb/development-kit-c64-and-fujinet) | cc65 | FujiNet |
| Apple II | [development-kit-apple2-and-fujinet](https://github.com/joergr72idb/development-kit-apple2-and-fujinet) | cc65 | FujiNet |
| Amstrad/Schneider CPC | [development-kit-cpc-and-m4](https://github.com/joergr72idb/development-kit-cpc-and-m4) | SDCC, RASM | M4 board |
| ZX Spectrum | [development-kit-zx-spectrum-and-spectranet](https://github.com/joergr72idb/development-kit-zx-spectrum-and-spectranet) | z88dk | Spectranet |
| Atari ST | [development-kit-atari-st-and-sting](https://github.com/joergr72idb/development-kit-atari-st-and-sting) | GCC 13 (m68k) | STinG |
| Sinclair QL | [development-kit-ql-and-fujinet](https://github.com/joergr72idb/development-kit-ql-and-fujinet) | C68 | FujiNet |
| IBM PC/AT | [development-kit-pc-and-fujinet](https://github.com/joergr72idb/development-kit-pc-and-fujinet) | Open Watcom | FujiNet |
| Commodore Amiga | [development-kit-amiga-and-fujinet](https://github.com/joergr72idb/development-kit-amiga-and-fujinet) | vbcc, vasm | FujiNet (serial port) |

## Example

![Quest of the Four in VS Code: eight machines built, shot and in the game](examples/vscode-quest-of-the-four.png)

*Quest of the Four in VS Code: eight machines (Atari XL, C64, Apple II, CPC, Atari ST, PC, QL, ZX
Spectrum) built and shot from one project file, all eight in the game against a local server
(2026-12-17; the Amiga client, the ninth, followed on 2026-12-19). More in [examples/](examples/README.md).*
