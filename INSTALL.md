# Setting up Retro Workbench

Linux (tested), macOS, or Windows through WSL2. You need VS Code, git, make and Python 3 - no Node,
no npm: the extension is plain JavaScript.

## 1. Kits and projects side by side

Put everything in one folder; the extension finds kits next to the project you open:

```sh
mkdir retro && cd retro
git clone https://github.com/joergr72idb/development-kit-c64-and-fujinet.git    # one per machine you want
git clone https://github.com/joergr72idb/quest-of-the-four.git                  # a project (optional)
git clone https://github.com/joergr72idb/retro-workbench.git
```

Kits: `development-kit-` + `atari-xl-and-fujinet`, `c64-and-fujinet`, `cpc-and-m4`,
`apple2-and-fujinet`, `atari-st-and-sting`, `pc-and-fujinet`, `ql-and-fujinet`,
`zx-spectrum-and-spectranet`.

## 2. Set up each kit once

```sh
cd development-kit-c64-and-fujinet
tools/setup-linux.sh          # or tools/setup-macos.sh; the README lists packages to install first
make check                    # "ready" = the kit works
cd ..
```

The setup builds the kit's toolchain and emulator into its own `opt/` folder (nothing system-wide).
Some kits need files you bring yourself (e.g. ROMs) - each kit's README says which.

## 3. Install the extension

```sh
ln -s "$PWD/retro-workbench/extension" ~/.vscode/extensions/joergr72idb.retro-workbench-0.1.0
```

Restart VS Code. (macOS: the same path. To try it without installing:
`code --extensionDevelopmentPath=$PWD/retro-workbench/extension quest-of-the-four`.)
A `git pull` in `retro-workbench` updates it; remove the link to uninstall.

## 4. Use it

1. Open a project folder in VS Code (e.g. `quest-of-the-four`), click the **Retro Workbench** icon in
   the activity bar: the **Machines** view lists the project's machines with their kit status.
2. Per machine: **Build**, **Run** (emulator window), **Shot** (headless run, screenshot + text
   screen in the shots panel), **Start the emulator for MCP** / **Call an MCP tool**.
3. **Build and shot all target machines** (button above the view) does every machine in turn.

A project without a `retroworkbench.json`: command palette, **Retro Workbench: Create a project
file**, pick the machines, then fill in each machine's `program` (the file your build makes). The
format is in [extension/README.md](extension/README.md).

Network clients need their server running for a meaningful shot (Quest: `python3
server/quest_server.py`, Retro Game Battle: `python3 server/game_battle_server.py`).

## If something is not found

- A machine shows **not ready**: run that kit's setup script, then **Refresh** in the view.
- **No kit found**: the kits are not next to the project - add their folder to the setting
  **Retro Workbench: Kit Folders**.
- What ran and why it failed: the output **Retro Workbench** (View > Output).
