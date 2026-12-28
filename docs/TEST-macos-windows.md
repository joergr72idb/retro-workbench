# Test evening: the workbench and the kits on macOS and Windows (2026-12-22, macOS done 2026-12-26)

Linux is tested, and **macOS too since 2026-12-26** (results below). Windows (WSL2) is still open.
Goal: install the `.vsix` and one or two kits the way a newcomer would, and write down every place
where we get stuck.

## Results so far

- **macOS** (2026-12-26, Apple Silicon, macOS 27): all nine kits set up with their
  `setup-macos.sh`, each checked with `make` and `make shot`; the workbench's unit tests and its
  integration test (24/24) ran on the Mac; `get-workbench.sh` set up the portable VS Code. One bug
  found and fixed (New project's program path where `/var` and `/tmp` are links). Not tested: an
  Intel Mac.
- **Windows (WSL2):** the kit setups of the Atari XL, Atari ST, Amiga, Apple II, C64, CPC and ZX
  Spectrum ran through. Learned: kits downloaded as ZIP and setups run with `sudo` cause
  trouble - the guide in retro-getting-started now warns about both. **Open:** the workbench itself
  on WSL (the quick test Q6/Q7 and the steps under Both systems), and the QL and PC setups (no logs).
- **The Windows computer of this test** (`wsl --version` and `wsl -l -v`, 2026-12-27): Windows
  10.0.26320.10270 (Windows 11, Insider), WSL 3.0.5.0, kernel 6.18.58.1-1, WSLg 1.0.79; Ubuntu is
  version 2 in `wsl -l -v`, so this is WSL2 (3.0.5 is the version of the WSL program). A preview
  Windows: a problem found here needs a second look on a normal Windows 11, which is not tested yet.

## Bring along

- `retro-workbench-0.1.5.vsix`: from the release `v0.1.5` on GitHub (`get-workbench.sh` from
  retro-getting-started fetches and checks it), or on a USB stick. Check a copy:
  `shasum -a 256 retro-workbench-0.1.5.vsix` (macOS) or `sha256sum ...` (WSL) must print
  `2985c8a35dfea224a8180dfd1107b136ea90eafbc0cbe242c034d53b9360e7dc`.
- This sheet. The kits come from GitHub through **Get kits** (public, at their newest tag: `v1.5` for the ZX Spectrum, Atari XL, Atari ST and QL, `v1.4` for the Amiga, CPC and PC, `v1.3` for
  the C64 and Apple II).
- Time: a kit's setup builds its tools from source - 10 to 60 minutes per kit. Start the setups
  first, test the rest while they run.

## What runs where

| Kit | macOS | Windows (WSL2) |
|---|---|---|
| all nine | yes (`setup-macos.sh`, tested 2026-12-26) | yes (Linux setup) |

Suggestion: **C64** (FujiNet, web UI, the most features) and **CPC** (quick to build) on both;
on Windows also the **ZX Spectrum**.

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
   Check: `wsl -l -v` shows VERSION 2 for Ubuntu (1: `wsl --set-version Ubuntu 2`). Write down
   `wsl --version` with the results.
   In Ubuntu: `sudo apt update && sudo apt install build-essential git python3 make`.
2. **VS Code** on Windows, plus its extension **WSL** (by Microsoft).
3. **Folder in Linux:** in the Ubuntu terminal `mkdir -p ~/retro/test && cd ~/retro/test && code .`
   - the first time this installs the VS Code server in Ubuntu by itself; then a VS Code window
   opens with **WSL: Ubuntu** at the bottom left. Everything below happens in
   this window. (Do not use a folder under `/mnt/c/...`: slow, and file permissions break the
   setups.)
4. **The .vsix into Linux:** copy it e.g. from Downloads: `cp /mnt/c/Users/<you>/Downloads/retro-workbench-0.1.5.vsix ~/`.
   Then in the Ubuntu terminal `code --install-extension ~/retro-workbench-0.1.5.vsix` (inside WSL
   this installs into the Ubuntu side), or in the WSL window: Extensions view, `...`, **Install from
   VSIX...**, pick `~/retro-workbench-0.1.5.vsix` (the file picker shows the Linux files).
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
| Q2 | macOS: `ls ~/retro-test/vscode/code-portable-data/extensions` | lists `joergr72idb.retro-workbench-0.1.5`: portable mode works |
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
| 1 | **Get kits** (view's `...` menu or the empty view): tick C64 and CPC (Windows: also ZX Spectrum), choose "next to the folder" | cloned into `~/retro/`, the message names the tag for each (C64 `v1.3`, CPC `v1.4`, the ZX Spectrum `v1.5`), and no git warning |
| 2 | **Set up now** | a terminal runs the setup scripts one after another; a missing package is printed as an install line - run it yourself, then Set up again |
| 3 | After the setup: the Machines view | the kits **ready**, each with a computer icon in its maker's colour; under a machine a **versions** line (`kit: v1.3`, ZX Spectrum `v1.5`, ...) |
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
