# Retro Workbench: the handbook

How to do things with the workbench, one task at a time. Chapters 1 to 4 build on each other: they take one small
program from an empty folder to a bug found and fixed. After that, read what you need. You should know some C.

Every button and setting is described in the [reference](../extension/README.md).

| I want to ... | Chapter |
|---|---|
| install it and get the kits | [1](#1-install-it) |
| write a program for several machines | [2](#2-your-first-program) |
| be told when a machine breaks | [3](#3-let-the-workbench-check-your-program) |
| find a bug | [4](#4-find-a-bug) |
| use the network | [5](#5-use-the-network) |
| run it on the real machine | [6](#6-onto-the-real-machine) |
| look into a program without its source | [7](#7-look-into-a-finished-program) |
| let an AI assistant help | [8](#8-work-with-an-ai-assistant) |
| get out of trouble | [9](#9-when-something-doesnt-work) |
| know what works on which machine | [10](#10-what-works-where) |

## 1. Install it

You need Linux, macOS, or Windows with WSL2 (only partly tested). The shortest way gets a separate VS Code with the
workbench in it:

```sh
curl -O https://raw.githubusercontent.com/joergr72idb/retro-getting-started/main/get-workbench.sh
sh get-workbench.sh
```

If you want it in the VS Code you already have, see [INSTALL.md](../INSTALL.md).

Then get a **kit** for each machine you want. A kit is a folder with that machine's compiler, emulator and tools.

1. Open a folder for your projects and click the robot in the bar on the left: the **Machines** view.
2. In the view's `...` menu choose **Get kits**, tick the machines and say where the kits should go. Next to your
   projects is best.
3. Say yes to the setup. It builds the tools in a terminal, once, from a minute to about half an hour per kit, for the TI-99/4A more than an hour. If a
   system package is missing, it prints the command to install it.

The kit is finished when its line in the view says **ready**. All ten kits take about 24 GB, so start with one or two.
The TI-99/4A also needs the ROMs of a real console, from your own files; its kit's README says how.
This handbook uses the **C64** and the **Atari ST**, because they disagree in an interesting way.

## 2. Your first program

1. In the `...` menu choose **New project**. Pick a place, give it a name, tick the C64 and the Atari ST, and answer
   **No** to the question about a server.
2. Click **Verify all target machines**, the first button above the view.

The workbench builds the program for both machines, runs each one in a hidden emulator and shows the screens side by
side:

![Verify all on four machines: the program on the left, the screens on the right](images/workbench-verify-all.png)

The project has two parts:

- `core/main.c` is your program. All machines share it.
- `platforms/<machine>/` holds what is different on each machine. You rarely need to touch it.

Now make it yours. Replace `core/main.c` with this small game, in which every level is worth more than the one before:

```c
#include "retro_platform.h"

static int score;

static void print_number(int n)
{
    static char digits[7];
    unsigned char at = 6;

    if (n < 0) { rp_print("-"); n = -n; }
    do { digits[--at] = (char)('0' + n % 10); n /= 10; } while (n > 0);
    rp_print(&digits[at]);
}

int main(void)
{
    unsigned char level;

    rp_init();
    rp_clear();
    for (level = 1; level <= 5; level++) {
        rp_print("PRESS A KEY\n");
        rp_wait_key();
        score += level * 2500;
        rp_print("SCORE ");
        print_number(score);
        rp_print("\n");
    }
    rp_print("GAME OVER\n");
    rp_wait_key();
    rp_exit();
    return 0;
}
```

To play it, click **Run** on a machine in the view. The emulator opens in its own window.

The `rp_` calls are the same on every machine: text, colours, own characters, sound, keys, joystick, time. They are all
described in your project's `core/retro_platform.h`, together with the few rules that keep a program portable. The most
important ones:

- Declare variables at the start of a block, and don't use `//` comments.
- `int` has 16 bits on the 8-bit machines and the PC, but 32 on the Atari ST, Amiga and QL.
- Write text in capitals, at most 31 characters a line.
- Don't use `printf`: it needs several kilobytes.

**To add a machine later**, get its kit and choose **Add a machine**. Your `core/` stays as it is.

## 3. Let the workbench check your program

Nobody looks at nine screens after every change. Write down what has to be on the screen instead. In
`retroworkbench.json`, replace the `"tests"` that New project wrote (they belong to its hello program):

```json
"tests": [
  { "name": "adds up the score", "keys": "type 11111", "expect": ["SCORE 37500", "GAME OVER"] }
]
```

Five keys end five levels: 2500 + 5000 + 7500 + 10000 + 12500 = 37500. Click **Verify all target machines** again. The
Atari ST passes, the C64 doesn't:

![The test passes on the Atari ST and fails on the C64](images/handbook-test.png)

Open **its screen** on the C64's card: it says `SCORE -28036`. The same C program gives two results, and chapter 4
finds out why.

Verify has more checks:

| Check | How to use it |
|---|---|
| **The picture changed** | Click **Keep as good** on a card when the screen is right. From then on every Verify says what is different from it. |
| **Machines show different text** | `"compare": { "reference": "atari-st" }` in the project file compares every text screen with that machine's. |
| **The program gets too big** | Nothing to do. The table above the screens shows the size and free memory. Above 90 % it warns, above 100 % the build fails. |
| **The compiler complains** | Nothing to do. Errors and warnings of all machines are in VS Code's Problems view, and a click goes to the line. |

A program that takes longer to start needs a later shot: raise `"shot": { "ms": 8000 }`, for all machines or for one.

## 4. Find a bug

The C64 says -28036 where 37500 should be. The **inspector** stops the program and looks inside.

1. Right-click the C64 in the view and choose **Open the inspector**. Click **Start emulator** and wait until **Screen**
   shows `PRESS A KEY`.
2. Under **Watch**, type `score` and click **Add**. Tick **every second**.
3. Under **Breakpoints**, type `main.c:24` and click **Add**. That is the line `score += level * 2500;`.
4. Under **Keys and joystick**, type `1` and click **Type**. The program stops at line 24.
5. Click **Next line**. The line has run, and `score` is 2500.
6. Click **Continue** and type the next `1`. Repeat this until level 5.

![The inspector at level 5: the line, the registers, the watched score and the C source](images/handbook-inspector.png)

After the fifth level Watch shows `$927C`, which is 37500. So the memory is right! The sum is stored correctly, but the
program prints it wrong. On the C64 an `int` has 16 bits and ends at 32767, so C reads the same bytes as -28036. The Atari
ST's `int` has 32 bits, with plenty of room.

The score is never negative, so the fix is the type. Change `score` and `n` to `unsigned int`, and delete the line with
`if (n < 0)`:

```c
static unsigned int score;

static void print_number(unsigned int n)
```

**Verify all target machines** again: both pass. Now click **Keep as good** on both cards.

More that helps when you hunt a bug:

- **Step** runs one machine instruction. **Step over** runs a whole subroutine, **Step out** goes back to the caller.
- **Point at an instruction** in the listing to see what it does. The **?** button opens the whole machine: memory map,
  chips, and all instructions with their cycles.
- **A variable changes and you don't know why?** Set a breakpoint on `write:score`. It stops wherever something writes
  there.
- **Chips** shows what your program has written into the video and sound chips, in words: `523 Hz`, `colour 4`.
- **Try a fix without building:** change a register while the program is stopped, or skip lines with **Go here**.

## 5. Use the network

### Fetch a text

One line gives your program the network: `#include "rp_net.h"`. This program fetches a text from a web server:

```c
#include "retro_platform.h"
#include "rp_net.h"

static char answer[200];

int main(void)
{
    rp_init();
    rp_clear();
    if (rp_net_get("127.0.0.1:8090", "/HELLO.TXT", answer, sizeof answer) >= 0)
        rp_print(answer);
    else
        rp_print("NO ANSWER\n");
    rp_wait_key();
    rp_exit();
    return 0;
}
```

For the other end, put a file `HELLO.TXT` into a new folder `server/` of your project and add this to
`retroworkbench.json`:

```json
"server": { "command": "python3 -m http.server 8090 --directory server", "port": 8090 }
```

The server is now the first line under your project, with **Start** and **Stop**. Verify starts and stops it by itself.

The emulators have the machine's network hardware built in, for example a FujiNet or the CPC's M4 board, so the same program
runs on the real machine later. The kits' setups bring the network
libraries. If the build stops because one is missing, your kit is older: update it and run its setup again.

**The licence:** the network code is GPL-3. Your own games at home are not affected. If you pass a program with the network on,
you have to do it under the GPL-3, with its source. A program without `rp_net.h` stays entirely yours.

Three machines need something extra:

- **TI-99/4A:** its emulated network card, a TIPI, has a setup of its own: `tools/setup-tipi.sh` in the kit.
- **Atari ST:** it reaches your computer as `10.0.2.2` instead of `127.0.0.1`.
- **Atari ST, QL and TI-99/4A:** they need their own commands for Run and Shot. **New project** writes them if you choose a server there.

### Start with a finished server

For a game of your own, answer the server question in **New project** with one of these:

| Choice | What you get |
|---|---|
| **High score list** | a five-second game; the ten best of all machines, also as a web page |
| **Chat** | every machine and the browser in one conversation |
| **Turn-based game for two** | three in a row, between two machines or against the browser |

The server is one small Python file in `server/`. Change the game in `play()` and the rules in the class `Board`.

These servers have no passwords and no encryption. Use them in your own network, not on the internet.

## 6. Onto the real machine

Right-click a machine in the view and choose **Send to the real machine**. The first time, it asks where to:

- **A folder** gets a disk image (`.atr`, `.d64`, `.st`, ...). Choose the folder that your TNFS server shares, and a
  FujiNet mounts the disk from there. Or choose an SD card.
- **The CPC's M4 card** gets the program over your network and starts it. Give its address: `m4://192.168.1.50`.

It remembers the place, so the next time one click is enough. **Make disk image** only writes the image.

If your program talks to a server on your computer, two things change:

1. The server has to listen to your network. Start the finished ones in a terminal with `--lan`, for example
   `python3 server/highscore.py --lan`.
2. The program needs your computer's address instead of `127.0.0.1`. With `--lan` the server prints the line for
   `core/server.h`.

Test on the real machine from time to time, not only at the end. An emulator is more patient than real hardware.

## 7. Look into a finished program

The **Investigator** works without the source, as freezer cartridges did in the 1980s. You need a project file that
only names the program, for example `retroworkbench.json` beside a game you own:

```json
{ "retroworkbench": "0.1", "name": "Old game", "machines": { "c64": { "program": "game.prg" } } }
```

Click the magnifying glass on the machine, then **Start emulator**. To get more lives:

1. **Find them.** You have 3 lives: choose *is*, type `3`, click **New search**. Lose a life, type `2` and click **Search
   on**. Repeat until only a few places are left.
2. **Change them.** Write `=9` into one of the places. If the screen doesn't follow, it was only a copy: click **Undo** and try the
   next one.
3. **Find who takes them.** Click **Who writes?** and lose another life. The machine stops at the instruction.
4. **Stop it.** Click **Disarm** beside the instruction. You don't lose lives any more.

![The Investigator: two places found, one changed, and the instruction that took the energy disarmed](images/handbook-investigator.png)

- **For a bar without a number**, begin with *unknown*, then go on with *went down* or *stayed the same*.
- **Before you try something risky**, click **Freeze**. **Restore** brings the whole machine back, even tomorrow.
- **On the Atari ST, Amiga, QL, PC and TI-99/4A**, also search with **2 bytes**.

All changes are in the emulator's memory only. The file is never changed.

## 8. Work with an AI assistant

An assistant such as Claude Code can build your program, look at the screen, press keys and set breakpoints. Two
entries in the `...` menu prepare your project for it:

- **Sync AGENTS.md** writes down how each machine is built and run.
- **Write the MCP config** connects the assistant to the emulators. It has to start the emulator for this: **Start the
  emulator for MCP** in the machine's menu.

Good questions are concrete: "The C64 test fails. Build it, look at `score` after each level and tell me why." The tests
from chapter 3 are useful here too: the assistant can see for itself whether its change works on all machines.

A whole project from the first question to nine machines: [How-to: Claude Code](howto-claude-code.md).

## 9. When something doesn't work

| What you see | What to do |
|---|---|
| The view is switched off | The folder isn't trusted: click **Trust this folder**. |
| A machine is **not ready** | Open its line to see what is missing. Then **Set up**. |
| **No kit found** | Put the kits next to your project, or add their folder to the setting **Kit Folders**. |
| The shot is black or shows the start screen | The program wasn't ready yet: raise `"ms"`. |
| Ports are taken | Another emulator is still running. **Check ports** names it, **Stop** in the machine's menu ends the kit's own. |
| A button in the inspector is grey | Point at it for the reason. Often the kit is too old: **Check for updates**. |
| The inspector doesn't know a name | Build first. On the Amiga, CPC and QL it doesn't know `static` variables. |
| The program works in the emulator only | Look at the server's address and the timing first (chapter 6). |

What ran and what it said is in **View > Output > Retro Workbench**.

Still stuck? **Report a problem** in the `...` menu collects everything a helper needs in one zip and takes out names, addresses
and passwords. Nothing is sent: you decide who gets it.

## 10. What works where

Building, Run, Verify, tests, the inspector with C lines, `rp_` calls and the network work on all ten machines. These parts
don't:

| | Atari XL | C64 | Apple II | CPC | ZX Spectrum | Atari ST | Amiga | QL | PC | TI-99/4A |
|---|---|---|---|---|---|---|---|---|---|---|
| Names of `static` variables | yes | yes | yes | - | yes | yes | - | - | yes | yes |
| Instructions explained in the listing | yes | yes | yes | yes | yes | yes | yes | yes | - | yes |
| Change registers | yes | yes | yes | - | - | yes | yes | yes | yes | yes |
| Stop when something is read (`read:`) | yes | yes | yes | yes | yes | - | - | - | yes | yes |
| Chips | yes | yes | yes | - | yes | yes | yes | yes | yes | yes |
| Freeze and Restore | yes | yes | yes | - | yes | yes | yes | yes | - | yes |
| Network on real hardware | tested | tested | not yet | tested | not yet | not yet | not yet | emulator only | tested | not yet |

The TI-99/4A's kit is the newest: it has not met a real TI yet. On macOS it needs version `v1.3` or newer.

As of version 0.1.29. The [reference](../extension/README.md) has the details, and [FEATURES.md](FEATURES.md) says what is still open.
