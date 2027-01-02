# Test evening: the workbench and the kits on macOS and Windows (2026-12-22, second Mac round 2026-12-30)

Linux is tested with every release. **macOS** was tested on 2026-12-26 with 0.1.1; what came after that is new there:
start with [the second round](#macos-second-round-0129). On Windows (WSL2) the kits, new projects and the
inspector are tested (2027-01-02).
Goal: install the `.vsix` and one or two kits the way a newcomer would, and write down every place
where we get stuck.

## Results so far

- **macOS, first round** (2026-12-26, workbench 0.1.1, Apple Silicon, macOS 27): all nine kits set up with their
  `setup-macos.sh`, each checked with `make` and `make shot`; the workbench's unit tests and its
  integration test (24/24) ran on the Mac; `get-workbench.sh` set up the portable VS Code. One bug
  found and fixed (New project's program path where `/var` and `/tmp` are links). Intel Macs
  are not supported.
- **Windows (WSL2), 2027-01-02, workbench 0.1.29:** all ten kits set up by one script (`build-all.sh` in
  retro-getting-started), each with `make check`, `make shot` and a new project; in the workbench a new project with the
  high score server, verified on all ten machines; the inspector and the web links work.
- **Windows (WSL2), first round** (2026-12-26): the kit setups of the Atari XL, Atari ST, Amiga, Apple II, C64, CPC and ZX
  Spectrum ran through. Learned: kits downloaded as ZIP and setups run with `sudo` cause
  trouble - the guide in retro-getting-started now warns about both.
- **The Windows computer of this test** (`wsl --version` and `wsl -l -v`, 2026-12-27): Windows
  10.0.26320.10270 (Windows 11, Insider), WSL 3.0.5.0, kernel 6.18.58.1-1, WSLg 1.0.79; Ubuntu is
  version 2 in `wsl -l -v`, so this is WSL2 (3.0.5 is the version of the WSL program). A preview
  Windows: a problem found here needs a second look on a normal Windows 11, which is not tested yet.

## macOS, second round: 0.1.29

For a Mac that has the kits from the first round. New since then: exact C lines and **Next line**, colours, sound and network in
new projects, test scripts, the **Investigator** on all nine machines, with Freeze (CPC and PC without), the **Chips** panel (all but the CPC), changed registers and **Go here**, updates by a click, big pictures, the (?) page.
The tenth kit, for the TI-99/4A, runs on macOS from `v1.3` on (2027-01-02: setup, a new project, TIPI and the network tried). The inspector was not
tried with it on a Mac yet, and this sheet leaves it out.
About an hour, most of it without you. Note for each step: OK / problem (exact message) / how long.

Use one Terminal window for parts A to C. `R` is the folder with your kits:

```sh
R=~/retro
ls -d $R/development-kit-*
```

### A. Up to date (about 15 minutes, most of it building)

`get-kits.sh` moves every kit to its newest tag. (A plain `git pull` in a kit fails with "You are not currently on a branch": kits from **Get kits** stand on a tag.) A kit with
changes of your own is left as it is, and the script says so.

```sh
curl -O https://raw.githubusercontent.com/joergr72idb/retro-getting-started/main/get-kits.sh
sh get-kits.sh $R
[ -d $R/retro-workbench ] || git clone https://github.com/joergr72idb/retro-workbench.git $R/retro-workbench
git -C $R/retro-workbench fetch --tags && git -C $R/retro-workbench checkout -q v0.1.29
(cd $R/development-kit-amiga-and-fujinet && tools/setup-macos.sh fs-uae)
(cd $R/development-kit-ql-and-fujinet && tools/setup-macos.sh xtc68 sqlux)
(cd $R/development-kit-zx-spectrum-and-spectranet && tools/setup-macos.sh)
for k in $(ls -d $R/development-kit-* | grep -v ti99); do echo "== $k"; make -s -C $k check | tail -1; done
```

| # | Step | Expected |
|---|---|---|
| A1 | `get-kits.sh` | ten lines: Atari XL `v1.13`, C64 `v1.11`, Apple II `v1.9`, CPC `v1.9`, Atari ST `v1.12`, PC `v1.12`, QL `v1.13`, ZX Spectrum `v1.13`, Amiga `v1.12`, TI-99/4A `v1.0` (or newer) |
| A2 | **FS-UAE** is built again | **the most important step of the evening:** the kit's patch is new, and the Mac's compiler (clang) is stricter than Linux's. It ends with the path of `fs-uae`. If not: keep `build/logs/fs-uae.log` |
| A3 | xtc68 and sQLux are built again (the compiler's repair for `char` divisions; a paused QL stays put; Freeze and Restore) | ends without an error, with the path of `sqlux` |
| A3a | Fuse is built again for the ZX Spectrum (Freeze and Restore) | `build Fuse (gtk)`, `build Fuse (null)`, then `done` |
| A4 | the last line | every kit is ready (without the TI-99/4A) |

The other kits need no new build.

### B. The tests that run by themselves (about 20 minutes)

They open VS Code windows and close them again: don't click into them. Your own VS Code settings stay untouched. If `code` isn't found:
`export CODE="/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"` first.

```sh
cd $R/retro-workbench/extension
curl -LO --output-dir ../dist --create-dirs https://github.com/joergr72idb/retro-workbench/releases/download/v0.1.29/retro-workbench-0.1.29.vsix
shasum -a 256 ../dist/retro-workbench-0.1.29.vsix
export RWB_VSIX=../dist/retro-workbench-0.1.29.vsix
tools/test.sh | grep -E ' (pass|fail) '
for t in chips_amiga chips_c64 chips_st chips_apple2 chips_pc chips_ql chips_zx chips investigate freeze investigate_c64 freeze_c64 investigate_zx freeze_zx investigate_cpc updates help; do echo "== $t"; RWB_INSPECT=$t tools/itest.sh ~/rwb-$t; done
```

Then the inspector on all nine machines. The first lines make a project with nine machines:

```sh
P=~/rwb-nine
sep=""; list=""
for k in $(ls -d $R/development-kit-* | grep -v ti99); do
  make -s -C $k new DIR=$P NAME=lines > /dev/null
done
cp test/integration/inspect_core.c $P/core/main.c
for d in $P/platforms/*; do
  m=${d##*/}; k=$(ls -d $R/development-kit-$m-and-*)
  make -s -C $d DEV=$k > $P/$m.log 2>&1 || echo "$m was not built: $P/$m.log"
  list="$list$sep\"$m\": { \"dir\": \"platforms/$m\", \"build\": \"make DEV=$k\", \"program\": \"platforms/$m/$(make -s -C $d DEV=$k program | sed "s|^$d/||")\" }"; sep=", "
done
echo "{ \"retroworkbench\": \"0.1\", \"name\": \"Nine\", \"machines\": { $list } }" > $P/retroworkbench.json
mkdir -p $P/.vscode; echo "{ \"retroWorkbench.kitFolders\": [\"$R\"] }" > $P/.vscode/settings.json
RWB_INSPECT=1 RWB_PROJECT=$P tools/itest.sh ~/rwb-inspect
```

| # | Step | Expected |
|---|---|---|
| B1 | `shasum` | `51295db0bf357ba089d3856ba6b31737072756c43d7ad922dd3b6392f8c460cf` |
| B2 | unit tests | 227 pass, 0 fail |
| B3 | `chips_amiga` | PASS: 19 registers as written, stops by the program and by the copper, a changed register arrives in the chip |
| B4 | `chips_c64`, `investigate_c64`, `freeze_c64` (C64); `chips_st` (Atari ST); `chips_apple2`, `chips_pc`, `chips_ql`, `chips_zx`; `chips`, `investigate`, `freeze` (Atari XL) | PASS, eleven times |
| B4a | `updates` (needs the network) | PASS: two old kits and an old workbench go to newer versions |
| B4b | `help` (Atari XL, C64, Apple II) | PASS, three times |
| B4c | `RWB_INSPECT=help RWB_HELP=z80 tools/itest.sh ~/rwb-helpz80` (CPC, ZX Spectrum) | PASS, twice |
| B4d | `RWB_INSPECT=help RWB_HELP=68000 tools/itest.sh ~/rwb-help68000` (Atari ST, Amiga, QL) | PASS, three times |
| B4e | `RWB_INSPECT=help RWB_HELP=pc tools/itest.sh ~/rwb-helppc` (PC) | PASS |
| B4f | `for k in highscore chat turns; do RWB_SERVER=$k tools/itest.sh ~/rwb-srv-$k; done` (New project with a server) | PASS, three times; the kits' setups bring the network libraries; the TI-99/4A also needs `tools/setup-tipi.sh` |
| B5 | the inspector on nine machines | nine lines `PASS ... inspector: <machine>` |
| B6 | the full test: `tools/itest.sh ~/rwb-full` (5 minutes) | only PASS lines |

A test that fails: look whether an emulator of an aborted test is still open and close it, run the test once more alone, then keep its whole output.

### C. By hand: what no script can judge (about 20 minutes)

Install the package in your VS Code (Extensions view, `...`, **Install from VSIX...**), then:

```sh
git clone https://github.com/joergr72idb/solder-bugs.git $R/solder-bugs 2> /dev/null || git -C $R/solder-bugs pull
```

Open the folder `solder-bugs` in VS Code.

| # | Step | Expected |
|---|---|---|
| C1 | **Run** on the Amiga, the C64 and the Atari XL | a window each, sound, and the game can be played with `A`, `D` and the space bar |
| C2 | Amiga: **Open the inspector**, **Start emulator**, begin the game, **Chips**: **Refresh** | the colours as small colour fields; beside the values `copper, line 39` and, after the first shot, `rp_tone`; a click on a chip's name folds it |
| C3 | **Who writes?** beside `AUD0PER`, then shoot | it stops in `rp_tone` |
| C4 | still stopped: note `d0`, **Set** it to `$1234`, then back to the old value; **Go here** on the next instruction; **Clear**, **Continue** | the register shows each value, and the game goes on |
| C5 | open the folder `~/rwb-nine`, the C64's inspector, **Start emulator**, breakpoint `tick`, then **Next line** a few times | from C line to C line of `main.c`, in less than a second each |
| C6 | Atari XL: inspector, **Pause**, the Investigator: value `3`, **New search**; **Freeze**, lose a life, **Restore** | the three lives are back |
| C6a | ZX Spectrum: the same as C6 with a value you see on its screen (its Fuse was built again by the setup) | the value is found; after **Restore** the screen is as it was |
| C7 | the windows of the emulators while they stand still | they don't "hang" (no spinning beach ball); after **Continue** they go on |
| C8 | **Get kits**, **Set up**, **Add a machine** (in an empty test folder): their dialogs, cancel at the last step if you like | readable, nothing cut off, **Esc** cancels |
| C8a | the top of the view; the magnifying glass at the Atari XL; a click on a picture in the shots panel, **Whole window**, **Esc**, **Run** | the workbench's version and ten kits, each kit with its version; the inspector asks for **Start emulator** and then shows the Investigator; the picture is big, and **Run** opens the emulator |
| C8b | the C64's inspector: **?**, type `carry` above the instructions; **Start emulator**, **Pause**, point at an instruction in the listing | overview, memory map and instructions are readable; the list gets shorter; the line under the listing explains the instruction |
| C8c | in an empty folder **New project**, two machines, **Turn-based game for two**; **Start** on the line Game server, **Run** one machine, open `http://127.0.0.1:6582/` in the browser, play | machine and browser play against each other |
| C9 | close everything, then `ps ax \| grep development-kit` | no emulator is left over |

### D. Clean up, and bring back

```sh
rm -r ~/rwb-nine ~/rwb-inspect ~/rwb-chips_amiga ~/rwb-chips_c64 ~/rwb-chips_st ~/rwb-chips_apple2 ~/rwb-chips_pc ~/rwb-chips_ql ~/rwb-chips_zx ~/rwb-chips ~/rwb-investigate ~/rwb-freeze ~/rwb-investigate_c64 ~/rwb-freeze_c64 ~/rwb-updates ~/rwb-help ~/rwb-helpz80 ~/rwb-help68000 ~/rwb-helppc ~/rwb-srv-highscore ~/rwb-srv-chat ~/rwb-srv-turns ~/rwb-full
```

Bring back: the notes, the output of a failed test, and `make versions` of the kit in question. The macOS version is in `sw_vers`.

## Bring along (for a computer without kits)

- `retro-workbench-0.1.29.vsix`: from the release `v0.1.29` on GitHub (`get-workbench.sh` from
  retro-getting-started fetches and checks it), or on a USB stick. Check a copy:
  `shasum -a 256 retro-workbench-0.1.29.vsix` (macOS) or `sha256sum ...` (WSL) must print
  `51295db0bf357ba089d3856ba6b31737072756c43d7ad922dd3b6392f8c460cf`.
- This sheet. The kits come from GitHub through **Get kits** (public, at their newest tag).
- Time: a kit's setup builds its tools from source - 10 to 60 minutes per kit. Start the setups
  first, test the rest while they run.

## What runs where

| Kit | macOS | Windows (WSL2) |
|---|---|---|
| all but the TI-99/4A | yes (`setup-macos.sh`, tested 2026-12-26) | yes (Linux setup, tested 2027-01-02) |
| TI-99/4A | yes, from `v1.3` on (tested 2027-01-02) | yes (Linux setup, tested 2027-01-02) |

Suggestion: **C64** (FujiNet, web UI, the most features) and **CPC** (quick to build) on both;
on Windows also the **ZX Spectrum**.

## macOS, from the beginning

1. **Before:** VS Code; Apple's command line tools (`xcode-select --install`: git, make, clang);
   Homebrew (https://brew.sh). The kits' setups install their Homebrew packages themselves or
   print the `brew install` line.
2. **Install:** VS Code, Extensions view, `...` menu, **Install from VSIX...**, pick the file.
   Expected: the **Get Started** page opens; a Retro Workbench icon in the activity bar.
3. **Folder:** create an empty folder, e.g. `~/retro/test`, and open it (File > Open Folder).
   Trust it when asked.
4. Continue with **Both systems** below.

## Windows (WSL2)

The workbench and the kits run inside Linux (Ubuntu in WSL2); VS Code on Windows shows them.
VS Code is installed **on Windows** (the normal installer), not inside Ubuntu. Its extension
**WSL** starts a small VS Code server inside Ubuntu, and the workbench runs there - next to the
kits, `make` and the emulators. The window on Windows only shows it.

1. **Before:** Windows 11 (emulator windows need WSLg; Windows 10 can do headless shots only).
   In PowerShell as administrator: `wsl --install` (Ubuntu), restart, create the Linux user.
   Check: `wsl -l -v` shows VERSION 2 for Ubuntu (1: `wsl --set-version Ubuntu 2`). Write down
   `wsl --version` with the results.
   In Ubuntu: `sudo apt update && sudo apt install build-essential git python3 make`.
2. **VS Code** on Windows, plus its extension **WSL** (by Microsoft).
3. **Folder in Linux:** in the Ubuntu terminal `mkdir -p ~/retro/test && cd ~/retro/test && code .`
   - the first time this installs the VS Code server in Ubuntu by itself; then a VS Code window
   opens with **WSL: Ubuntu** at the bottom left. Everything below happens in
   this window. (Do not use a folder under `/mnt/c/...`: slow, and file permissions break the
   setups.)
4. **The .vsix into Linux:** copy it e.g. from Downloads: `cp /mnt/c/Users/<you>/Downloads/retro-workbench-0.1.29.vsix ~/`.
   Then in the Ubuntu terminal `code --install-extension ~/retro-workbench-0.1.29.vsix` (inside WSL
   this installs into the Ubuntu side), or in the WSL window: Extensions view, `...`, **Install from
   VSIX...**, pick `~/retro-workbench-0.1.29.vsix` (the file picker shows the Linux files).
   Expected: the Extensions view lists it under **WSL: Ubuntu - Installed**, the Retro Workbench
   icon is in the activity bar, Get Started opens.
5. Continue with **Both systems** below.

**Not like this:**
- Opening `\\wsl$\Ubuntu\home\...` in a normal (Windows) VS Code window: the workbench then runs on
  Windows, where there is no `make`, no toolchain and no kit setup (Get kits says: on Windows use
  WSL2).
- VS Code installed inside Ubuntu (possible through WSLg, but not the normal way, and not what
  users would do).

**Expected on Windows:** emulator windows (Run) appear as normal Windows windows (WSLg, Windows 11);
the FujiNet web UI link should open in the Windows browser - note whether it does.

## The quick way: `get-workbench.sh` (about 10 minutes, no kits needed)

The script from retro-getting-started is what newcomers will use: it fetches VS Code (macOS: a
portable copy of its own) and the workbench release, and starts it. Its Linux and macOS parts are
tested; the WSL part (Q6, Q7) is not. Run it in a **test folder** first, so the steps above stay a separate test.

**Get the script:**

```sh
curl -O https://raw.githubusercontent.com/joergr72idb/retro-getting-started/main/get-workbench.sh
sh get-workbench.sh ~/retro-test
```

| # | Step | Expected |
|---|---|---|
| Q1 | macOS: the run above | "VS Code 1.x: downloading ...", "Workbench: ... checksum OK", "Ready", then a VS Code window with the workbench's **Get Started** page (VS Code may first show its own sign-in dialog: "Continue without Signing In") |
| Q2 | macOS: `ls ~/retro-test/vscode/code-portable-data/extensions` | lists `joergr72idb.retro-workbench-0.1.29`: portable mode works |
| Q3 | macOS: your normal VS Code (if you have one), Extensions view | **no** Retro Workbench there: the copy is separate |
| Q4 | the same command again | "VS Code 1.x: already there", no second download |
| Q5 | macOS: `~/retro-test/start-workbench.sh` | the copy starts again on `~/retro-test/my-first-project` |
| Q6 | Windows: in Ubuntu, after VS Code and its WSL extension are installed on Windows | "VS Code: the Windows one, through WSL", the workbench installed, a **WSL: Ubuntu** window on `~/retro-test/my-first-project` |
| Q7 | Windows: the same, but before VS Code is installed (or in a fresh Ubuntu) | a clear message with the `winget install` line, nothing else happens |
| Q8 | `rm -rf ~/retro-test` | everything from the script is gone (macOS: the VS Code copy too) |

If a step fails, note the script's last lines on screen. Things to watch on macOS: whether the app
unpacks and starts at all (Gatekeeper messages), and whether it uses its own settings or yours.

## Both systems

Note for each step: OK / problem (exact message) / how long it took.

| # | Step | Expected |
|---|---|---|
| 1 | **Get kits** (view's `...` menu or the empty view): tick C64 and CPC (Windows: also ZX Spectrum), choose "next to the folder" | cloned into `~/retro/`, the message names the tag for each (C64 `v1.11`, CPC `v1.8`, the ZX Spectrum `v1.12`, or newer), and no git warning |
| 2 | **Set up now** | a terminal runs the setup scripts one after another; a missing package is printed as an install line - run it yourself, then Set up again |
| 3 | After the setup: the Machines view | the kits **ready**, each with a computer icon in its maker's colour; under a machine a **versions** line (`kit: v1.11`, ZX Spectrum `v1.12`, ...) |
| 4 | **New project** (in this folder), tick the ready kits | `core/main.c` opens, the machines appear under the project |
| 5 | **Verify all** (button above the view) | the shots panel: one hello screen per machine |
| 6 | **Keep all last shots as good**, then **Verify all** again | every card: "same picture; same text" |
| 7 | **Run** on the C64 (emulator window), then the **FujiNet web UI** link under the C64 (or on its card) | the link turns to **running**; a click opens the FujiNet page in your default browser (Windows: the Windows browser) |
| 8 | **Stop**, then the link again | "starts with Run"; a click asks first |
| 9 | CPC: **M4 SD card** link | the folder opens in Finder (Windows: in WSL this may do nothing - note what happens) |
| 10 | A machine's menu: **Copy the kit's versions**, paste it into the notes | the kit line and its parts |
| 11 | **Add a machine** (+ on a kit under Other kits, if one is left) | its folder appears, Verify works for it |
| 12 | C64: **Open the inspector**, Start emulator, then breakpoint `main` | the inspector connects; Pause shows registers and code with names |
| 13 | **Report a problem** on the C64, then **Show the zip** | the report opens; Finder (Windows: the Explorer) shows the zip |

## When something goes wrong

- The **Retro Workbench** output (View > Output, pick "Retro Workbench") has every command and its
  output: copy the part around the error.
- **Report a problem** (the view's `...` menu) puts all of this into one zip.
- A setup step's log: `build/logs/<part>.log` in the kit's folder.
- `make check` and `make versions` in the kit's folder say what is there and what is missing.
- A screenshot of the window helps, too.

## Afterwards

Bring the notes back; every "problem" becomes a fix in the kit or the workbench, and the
WSL line under "Not yet" in `docs/FEATURES.md` changes to what really ran.
