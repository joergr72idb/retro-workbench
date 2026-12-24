# Test evening: the workbench and the kits on macOS and Windows (2026-12-22)

Linux is tested; macOS and Windows (WSL2) are not. Goal of the evening: install the `.vsix` and
one or two kits the way a newcomer would, and write down every place where we get stuck.

## Bring along

- `retro-workbench-0.1.0.vsix`: from the release `v0.1.0` on GitHub (`get-workbench.sh` from
  retro-getting-started fetches and checks it), or on a USB stick. Check a copy:
  `shasum -a 256 retro-workbench-0.1.0.vsix` (macOS) or `sha256sum ...` (WSL) must print
  `93276fb4604b05790e65f288417e838765d28cf69075bbaf5a5ce06447c456b5`.
- This sheet. The kits come from GitHub through **Get kits** (public, at their newest tag: `v1.1` for the QL and ZX Spectrum, `v1.0` for the others).
- Time: a kit's setup builds its tools from source - 10 to 60 minutes per kit. Start the setups
  first, test the rest while they run.

## What runs where

| Kit | macOS | Windows (WSL2) |
|---|---|---|
| Atari XL, C64, Apple II, CPC | yes (`setup-macos.sh`, checked in November) | yes (Linux setup) |
| Atari ST, PC, QL, ZX Spectrum, Amiga | no setup for macOS - Set up says so (expected) | yes (Linux setup) |

Suggestion: **C64** (FujiNet, web UI, the most features) and **CPC** (quick to build) on both;
on Windows also the **ZX Spectrum** (a Linux-only kit).

## macOS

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
   In Ubuntu: `sudo apt update && sudo apt install build-essential git python3 make`.
2. **VS Code** on Windows, plus its extension **WSL** (by Microsoft).
3. **Folder in Linux:** in the Ubuntu terminal `mkdir -p ~/retro/test && cd ~/retro/test && code .`
   - the first time this installs the VS Code server in Ubuntu by itself; then a VS Code window
   opens with **WSL: Ubuntu** at the bottom left. Everything below happens in
   this window. (Do not use a folder under `/mnt/c/...`: slow, and file permissions break the
   setups.)
4. **The .vsix into Linux:** copy it e.g. from Downloads: `cp /mnt/c/Users/<you>/Downloads/retro-workbench-0.1.0.vsix ~/`.
   Then in the Ubuntu terminal `code --install-extension ~/retro-workbench-0.1.0.vsix` (inside WSL
   this installs into the Ubuntu side), or in the WSL window: Extensions view, `...`, **Install from
   VSIX...**, pick `~/retro-workbench-0.1.0.vsix` (the file picker shows the Linux files).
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

## Both systems

Note for each step: OK / problem (exact message) / how long it took.

| # | Step | Expected |
|---|---|---|
| 1 | **Get kits** (view's `...` menu or the empty view): tick C64 and CPC (Windows: also ZX Spectrum), choose "next to the folder" | cloned into `~/retro/`, the message names the tag for each (`v1.0`; the ZX Spectrum `v1.1`), and no git warning |
| 2 | **Set up now** | a terminal runs the setup scripts one after another; a missing package is printed as an install line - run it yourself, then Set up again |
| 3 | After the setup: the Machines view | the kits **ready**, each with a computer icon in its maker's colour; under a machine a **versions** line (`kit: v1.0`, ZX Spectrum `v1.1`, ...) |
| 4 | **New project** (in this folder), tick the ready kits | `core/main.c` opens, the machines appear under the project |
| 5 | **Verify all** (button above the view) | the shots panel: one hello screen per machine |
| 6 | **Keep all last shots as good**, then **Verify all** again | every card: "same picture; same text" |
| 7 | **Run** on the C64 (emulator window), then the **FujiNet web UI** link under the C64 (or on its card) | the link turns to **running**; a click opens the FujiNet page in your default browser (Windows: the Windows browser) |
| 8 | **Stop**, then the link again | "starts with Run"; a click asks first |
| 9 | CPC: **M4 SD card** link | the folder opens in Finder (Windows: in WSL this may do nothing - note what happens) |
| 10 | A machine's menu: **Copy the kit's versions**, paste it into the notes | the kit line and its parts |
| 11 | **Add a machine** (+ on a kit under Other kits, if one is left) | its folder appears, Verify works for it |
| 12 | macOS only: **Set up** on a Linux-only kit (e.g. get the ZX Spectrum kit first) | a clear message: no setup for macOS |

## When something goes wrong

- The **Retro Workbench** output (View > Output, pick "Retro Workbench") has every command and its
  output: copy the part around the error.
- A setup step's log: `build/logs/<part>.log` in the kit's folder.
- `make check` and `make versions` in the kit's folder say what is there and what is missing.
- A screenshot of the window helps, too.

## Afterwards

Bring the notes back; every "problem" becomes a fix in the kit or the workbench, and the
platform line in `docs/FEATURES.md` ("Tested on Linux only") changes to what really ran.
