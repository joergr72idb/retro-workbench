# How-to: Claude Code and the Retro Workbench in VS Code

This guide sets up an AI coding assistant, Claude Code, next to the Retro Workbench in VS Code. Then
it walks through one project from start to finish. Claude writes a network program for one computer,
the workbench builds and tests it, and Claude ports it to the other seven machines.

The example is **Retro Weather**: the temperature in Celle, fetched from the internet over a raw TCP
connection. It is a small program, and it tests the whole network path of each machine. The
finished project is not published: the steps below build it again. This is what "Verify all target
machines" showed for it:

![Retro Weather on nine machines](images/retro-weather-all.png)

*The QL's network part is [fujinet-ql](https://github.com/joergr72idb/fujinet-ql): an unofficial experiment that runs in the emulator only.*

## 1. What you need

- VS Code 1.94 or newer with the Retro Workbench installed (see [INSTALL.md](../INSTALL.md)), the
  kits next to your projects, and `make check` passing in each kit.
- A Claude account with Claude Code: a paid Claude plan (Pro, Max, Team or Enterprise) or an
  Anthropic Console account.
- Internet access for the emulators: the kits' FujiNet-PC, the ST's SLIP bridge and the others go
  out through your PC.

## 2. Install Claude Code in VS Code

1. In VS Code, open the Extensions view (Ctrl+Shift+X), search for **Claude Code** and install
   the one published by **Anthropic** (ID `anthropic.claude-code`). From a terminal:
   `code --install-extension anthropic.claude-code`.
2. Open any file. A Claude icon (an orange starburst) appears at the top right of the editor.
   Click it.
3. Sign in: choose **Claude.ai subscription** or **Anthropic Console** and finish in the browser.
   If the browser doesn't come back to VS Code, copy the code it shows into VS Code and click
   **Continue**.

How to open it later: the **Claude Code** item in the status bar, or the Command Palette
(Ctrl+Shift+P) with "Claude Code: Open in Side Bar" or "Open in New Tab". Useful keys on Linux:

| Key            | Does                                            |
|----------------|-------------------------------------------------|
| Ctrl+Esc       | jump to Claude's input box                      |
| Ctrl+Shift+Esc | a new conversation in a tab                     |
| Alt+K          | mention the selected lines (`@file#lines`)      |
| Enter          | send (Shift+Enter: new line)                    |

Claude sees the open file and your selection. You can also name files with `@`, for example
`@c64/Makefile`.

The extension brings its own copy of Claude Code. To use Claude in VS Code's terminal as well
(Ctrl+\`, then `claude`), install the command-line version
(https://code.claude.com/docs/en/setup). Both use the same login and the same settings.

## 3. Open the project folder

Projects and kits live side by side. The workbench and the Makefiles look for the kits next to the
project:

```
ClaudeCode/
├── development-kit-c64-and-fujinet/
├── development-kit-atari-xl-and-fujinet/
├── ... (the other kits)
└── retro-weather/            <- File > Open Folder... this one
```

1. Create the empty folder, open it with **File > Open Folder...** and answer **Yes, I trust the
   authors**. In Restricted Mode the workbench doesn't run makes. Claude Code asks for trust
   separately.
2. The Retro Workbench view lists every kit it found under **Kits**. A red entry means that kit
   isn't ready: open it and run its `make check`.

## 4. Let Claude write the program for one machine

Begin with one machine whose kit you know works. The C64 is a good choice. In the Claude panel:

> Create a new project in this folder: a C64 program that shows the current weather in Celle.
> Use the C64 kit next to this folder (../development-kit-c64-and-fujinet: cc65 and fujinet-lib).
> Open a raw TCP connection with fujinet-lib to wttr.in port 80. Send the HTTP request yourself:
> `GET /Celle?format=%C;%t HTTP/1.0` with `Host: wttr.in` and `User-Agent: curl`. Read until the
> server closes the connection, then show the sky and the temperature. Put the network and parsing
> code in common/ and the C64 screen code in c64/, so other machines can reuse the core. The
> Makefile needs `make`, `make run` and `make shot` like the kit's samples. Read the kit's README
> and CLAUDE.md first.

Tips:

- **Plan first.** Type `/plan` before the prompt, or pick Plan mode under the input box. Claude
  shows its plan, and you approve it before any file changes.
- **Review the changes.** In the default mode every edit appears as a diff with Accept and Reject.
  "Claude Code: Review Session Changes" lists all of them. If a step goes wrong, hover over an
  earlier message and choose "Rewind code to here".
- **A CLAUDE.md for the project.** Ask Claude to write one, or use **Instructions** in the `/`
  menu. It holds the rules Claude reads at the start of every conversation: where the kits are,
  which files belong to a machine, how to check a change. The Retro Weather `CLAUDE.md` is a
  working example.
- **Claude can test as well.** It can run `make` and `make shot` in the terminal and then read
  `c64/build/shot.txt`, which is the C64 screen as text. Ask it to: "Build it and run `make shot`
  until shot.txt shows the temperature."

## 5. Hand the project to the workbench

1. Command Palette: **Retro Workbench: Create a project file (retroworkbench.json)**. Choose the
   C64. The file lists each target machine with its folder, build command and program file:

   ```json
   {
     "retroworkbench": "0.1",
     "name": "Retro Weather",
     "shot": { "ms": 20000, "keys": "" },
     "machines": {
       "c64": { "dir": "c64", "build": "make", "program": "c64/weather.prg" }
     }
   }
   ```

2. In the Retro Weather group of the workbench view, click the C64's **Build** and then **Shot**.
   A network program needs more time than a hello-world: give the shot 20 seconds or more
   (`"ms"`, per machine under `"shot"`).
3. **Show the shots** opens the picture and the screen text. If you see `TCP: 200 BYTES RECEIVED`
   and a temperature, the C64's whole TCP path works: program, fujinet-lib, FujiNet-PC, the
   internet and back.

## 6. Port to the other machines

Ask Claude to add one machine at a time. The prompt names the kit and how to check the result:

> Add the Atari XL to this project (kit ../development-kit-atari-xl-and-fujinet). Keep
> common/weather_core.c unchanged if you can; put the Atari parts in atari/ like c64/. Add the
> machine to retroworkbench.json. Build it and run `make shot` until atari/build/shot.txt shows
> the temperature.

After each machine, use **Verify all target machines** (the toolbar of the workbench
view). It builds and shoots every target and shows all screens side by side. Something that worked
before and now fails is visible at once.

Good order for the other eight machines, from easy to hard:

1. **Atari XL, Apple //e**: cc65 and fujinet-lib like the C64. A new `platform.c` is enough.
2. **CPC (M4)**: SDCC and fujinet-network-cpc, the same calls.
3. **PC (DOS)**: Open Watcom and fujinet-lib for MS-DOS.
4. **ZX Spectrum**: z88dk and fujinet-network-zx-spectrum. The screen code is the work.
5. **Atari ST, Sinclair QL**: no fujinet-lib. A small shim gives them the same `network_*` calls
   (STinG on the ST, a QDOS network driver on the QL). Quest of the Four has both. Tell Claude
   where to find them.
6. **Amiga** (the 9th kit, `development-kit-amiga-and-fujinet`): GCC, and FujiNet on the serial
   port through the kit's `lib/fujinet`. It has the same `network_*` calls, so it is like the
   Atari XL again. Only the city has to go into a header, because the optional vbcc's `vc` loses
   the quotes of a `-D` string.

## 7. Let Claude look into the emulator (MCP)

Each kit has an MCP server: a tool interface for AI agents. Through it Claude can read the
emulator's screen and memory, type keys, set breakpoints and step through code. This helps when a
program hangs and the shot shows nothing useful.

1. Register the server in the project's `.mcp.json`. Retro Weather has the C64 one:

   ```json
   { "mcpServers": { "c64": { "type": "stdio", "command": "python3",
                              "args": ["../development-kit-c64-and-fujinet/tools/c64_mcp.py"] } } }
   ```

   The other kits' servers are in their `retrokit.json` (key `mcp`). In Claude Code, `/mcp` shows
   the servers and adds new ones (**Add server**).
2. Start the emulator for it: the workbench's **Start the emulator for MCP**, or
   `make -C ../development-kit-c64-and-fujinet mcp PRG=$PWD/c64/weather.prg`.
3. Ask, for example: "Use the c64 tools: show me the screen, then the bytes at $0400."

## 8. What happened in the real run

Retro Weather was built exactly this way. These problems came up, and the fixes are worth
knowing for your own projects:

- **C64, PETSCII.** cc65 stores string literals in PETSCII. It also translates character
  constants such as `'a'` and the escapes `'\r'` and `'\n'`. The first version sent a broken
  request and printed "/VERCAST". The fix: build CR LF and the ASCII letter ranges from numbers
  (`13`, `10`, `0x61`).
- **Atari ST, user mode.** STinG's name lookup (`resolve`) crashes when the program runs in
  supervisor mode. Quest of the Four had only ever opened IP addresses, so nobody had seen it. The
  weather client runs in user mode and reads the timer through `Supexec`.
- **Atari ST kit on Debian 13.** The SLIP bridge was written for libslirp 4.9. Debian 13 has 4.8.
  The kit now builds with both.
- **QL.** The QL's network test script could only start a program called `quest`. It now takes
  `PROG=`.
- **HTTP/1.0 on purpose.** With 1.0 the server closes the connection after its answer, so "the
  connection closed" means "everything has arrived". This keeps the read loop simple on every
  machine.
- **`User-Agent: curl`.** Without it wttr.in sends an HTML page instead of the short text.

With all nine passing, every kit's network path is tested: from the C program through each
machine's network device to a real web server and back.
