# Retro Workbench

Idea for a Visual Studio Code extension: one place to write software for retro computers, build it
for many machines from one source, and add new machines by importing their development kits.

Status: **concept agreed, MVP being built** (first slice of the extension works on Linux). Read [CONCEPT.md](CONCEPT.md).
The kit description format (`retrokit.json`, in every kit since 2026-12-17): [kits/](kits/README.md).

The VS Code extension (MVP, first slice 2026-12-17): [extension/](extension/README.md).

Setting it up: [INSTALL.md](INSTALL.md).

With an AI assistant: [docs/howto-claude-code.md](docs/howto-claude-code.md) - Claude Code in VS Code
writes a network program (the weather in Celle over TCP) for one machine, the workbench builds and
shoots it, Claude ports it to the other seven.

## Example

![Quest of the Four in VS Code: eight machines built, shot and in the game](examples/vscode-quest-of-the-four.png)

*Quest of the Four in VS Code: eight machines (Atari XL, C64, Apple II, CPC, Atari ST, PC, QL, ZX
Spectrum) built and shot from one project file, all eight in the game against a local server.
More in [examples/](examples/README.md).*
