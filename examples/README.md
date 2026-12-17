# Examples: the extension in VS Code

Two real projects, opened in VS Code with the Retro Workbench extension (MVP, 2026-12-17). Left:
the **Machines** view - the project's target machines, each with its kit's `make check` result.
Right: the **shots panel** - every machine's last `make shot`, drawn at 4:3, with its text screen
folded underneath.

## Quest of the Four - eight machines

![Quest of the Four in VS Code: eight machines in the shots panel](vscode-quest-of-the-four.png)

[Quest of the Four](https://github.com/joergr72idb/quest-of-the-four) is a four-player game with
one shared C core and a client per machine. Its `retroworkbench.json` lists eight clients: Atari XL,
C64, Apple II, CPC, Atari ST, PC (DOS), QL and ZX Spectrum. **Build and shot all target machines**
built each client with its kit and ran it headless against a local Quest server - all eight
joined the game. The Atari ST and QL clients use their own `make shot` (a serial bridge, a
network driver), the other six the kit's.

## Retro Game Battle - four machines

![Retro Game Battle in VS Code: four machines at the game menu](vscode-retro-game-battle.png)

[Retro Game Battle](https://github.com/joergr72idb/retro-game-battle) is a network game server
with C clients for four 8-bit machines. Each shot types the menu keys in milliseconds (the key
script core every kit understands: server RETURN, PIN RETURN, game 1) and ends at "waiting for
opponent". The kits the project does not target are listed under **Other kits**.

## How they were made

```sh
cd extension
RWB_PROJECT=../../quest-of-the-four RWB_SCREENSHOT=../examples/vscode-quest-of-the-four.png tools/itest.sh
```

`tools/itest.sh` starts VS Code with its own settings (yours are not touched) as an X11 window,
opens the Machines view and the shots panel with the project's last shots, and captures the window
with ImageMagick's `import`. The shots themselves come from an earlier **Build and shot all**
run (`RWB_PROJECT=... tools/itest.sh` without `RWB_SCREENSHOT`).
