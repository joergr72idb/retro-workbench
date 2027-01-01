#!/bin/sh
# Integration test in a real VS Code with its own settings and extension folders (nothing of your
# own VS Code is used or changed). Needs the kits next to this repository and a desktop session.
#   tools/itest.sh [WORK_DIR]
#   RWB_PROJECT=../../my-game tools/itest.sh [WORK_DIR]   a real project: build and shot all its targets
#   RWB_INSPECT=1 RWB_PROJECT=... tools/itest.sh   the inspector on all its machines (or RWB_INSPECT=c64,cpc);
#                      its core/main.c must be test/integration/inspect_core.c
#   RWB_INSPECT=investigate tools/itest.sh   the Investigator on the Atari XL, with its own little game
#   RWB_INSPECT=freeze tools/itest.sh        its freeze and restore (both also with _c64, _zx, _apple2, _st, _amiga, _ql and _ti, investigate with _cpc and _pc: investigate_c64, freeze_zx)
#   RWB_INSPECT=chips tools/itest.sh         the Chips panel and changed registers
#   RWB_INSPECT=chips_amiga tools/itest.sh   the same panel on the Amiga: known values, the copper, who wrote what
#   RWB_INSPECT=chips_c64 tools/itest.sh     and on the C64: the SID, a sprite, what only VICE knows
#   RWB_INSPECT=chips_apple2 (chips_pc, chips_ql, chips_zx, chips_ti) tools/itest.sh   and on the other five, with one program for all
#   RWB_INSPECT=chips_st tools/itest.sh      and on the Atari ST: colours, the sound chip, the timers' start values
#   RWB_INSPECT=help tools/itest.sh         the (?) page and the explained instructions on the Atari XL, C64 and Apple II
#   RWB_INSPECT=help RWB_HELP=z80 tools/itest.sh   the same on the CPC and the ZX Spectrum (RWB_HELP=68000: Atari ST, Amiga, QL; RWB_HELP=ti: TI-99/4A; RWB_HELP=pc)
#   RWB_INSPECT=updates tools/itest.sh      old kits and an old workbench go to their newest versions (needs the network)
#   RWB_SERVER=highscore (chat, turns) tools/itest.sh   New project with that server on all machines (RWB_MACHINES=c64,cpc: only these)
#   RWB_STEPS='New project' tools/itest.sh   only the steps whose name matches (a regular expression)
#   RWB_VSIX=../dist/retro-workbench-0.1.12.vsix tools/itest.sh   the same tests on the installed package
#   RWB_VISIBLE=1 tools/itest.sh             in a window on the desktop (else on a screen of its own nobody sees, with Xvnc or Xvfb)
#                      The CPC needs it: its emulator hangs on TightVNC's Xvnc, which has no RANDR and no GLX
set -e
case "$1" in
    -h|--help) sed -n '2,/^set -e/{/^#/p}' "$0"; exit 0 ;;
    -*) echo "itest: unknown option $1 (the only argument is a work folder)" >&2; exit 2 ;;
esac
EXT=$(cd "$(dirname "$0")/.." && pwd)
FAMILY=$(cd "$EXT/../.." && pwd)
W=${1:-${TMPDIR:-/tmp}/retro-workbench-itest}
mkdir -p "$W" && W=$(cd "$W" && pwd)    # absolute, so rm -rf below only ever sees $W/project
CODE=${CODE:-code}
rm -f "$W/result.json"
rm -rf "$W/extensions" "$W/dev"
mkdir -p "$W/user" "$W/extensions"
DEV=$EXT
if [ -n "$RWB_VSIX" ]; then
    # the package as a user gets it: installed into the test's own extension folder. VS Code runs
    # tests only with a development extension, so it gets an empty one; the tests come from here.
    VSIX=$(cd "$(dirname "$RWB_VSIX")" && pwd)/$(basename "$RWB_VSIX")
    [ -f "$VSIX" ] || { echo "itest: no package $RWB_VSIX (python3 -I tools/package.py)" >&2; exit 2; }
    "$CODE" --user-data-dir "$W/user" --extensions-dir "$W/extensions" --install-extension "$VSIX" --force \
        > "$W/install.log" 2>&1 || { echo "itest: install failed"; cat "$W/install.log"; exit 1; }
    DEV=$W/dev
    mkdir -p "$DEV"
    printf '{ "name": "rwb-itest-host", "publisher": "itest", "version": "0.0.0", "engines": { "vscode": "*" } }\n' > "$DEV/package.json"
fi
case "$RWB_INSPECT" in
    investigate|freeze|chips) M=atari-xl; T=atari; KIT=development-kit-atari-xl-and-fujinet; P=GAME.xex ;;
    investigate_c64|freeze_c64) M=c64; T=c64; KIT=development-kit-c64-and-fujinet; P=game.prg ;;
    investigate_apple2|freeze_apple2) M=apple2; T=apple2enh; KIT=development-kit-apple2-and-fujinet; P=game.po ;;
    *) M= ;;
esac
[ -n "$RWB_PROJECT" ] || rm -rf "$W/game/.retroworkbench"    # the freezes of a run before
if [ -z "$RWB_PROJECT" ]; then case "$RWB_INSPECT" in
    investigate_zx|freeze_zx|investigate_cpc|investigate_st|freeze_st|investigate_amiga|freeze_amiga|investigate_ql|freeze_ql|investigate_ti|freeze_ti|investigate_pc)
        # the same for the others: built as a project, then only the program is taken
        SRC=investigate_more.c D=
        case "$RWB_INSPECT" in
            *_zx) M=zx-spectrum; KIT=development-kit-zx-spectrum-and-spectranet; P=game.tap; SRC=investigate_z80.c ;;
            *_cpc) M=cpc; KIT=development-kit-cpc-and-m4; P=GAME.BIN; SRC=investigate_z80.c ;;
            *_st) M=atari-st; KIT=development-kit-atari-st-and-sting; P=GAME.TOS; D=build/ ;;
            *_amiga) M=amiga; KIT=development-kit-amiga-and-fujinet; P=game; D=build/ ;;
            *_ql) M=ql; KIT=development-kit-ql-and-fujinet; P=game; D=build/ql/ ;;
            *_ti) M=ti99-4a; KIT=development-kit-ti99-4a-and-tipi; P=GAME1 ;;
            *_pc) M=pc; KIT=development-kit-pc-and-fujinet; P=game.img ;;
        esac
        RWB_PROJECT=$W/game
        mkdir -p "$RWB_PROJECT/.vscode"
        [ -d "$W/source/platforms/$M" ] || make -s -C "$FAMILY/$KIT" new DIR="$W/source" NAME=game > "$W/new.log"
        cp "$EXT/test/integration/$SRC" "$W/source/core/main.c"
        make -s -C "$W/source/platforms/$M" DEV="$FAMILY/$KIT" > "$W/build.log" 2>&1 || { echo "itest: the test program was not built"; cat "$W/build.log"; exit 1; }
        cp "$W/source/platforms/$M/$D$P" "$RWB_PROJECT/$P"
        printf '{ "retroworkbench": "0.1", "name": "Investigator test", "machines": { "%s": { "program": "%s" } } }\n' $M $P > "$RWB_PROJECT/retroworkbench.json"
        printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$RWB_PROJECT/.vscode/settings.json"
        M= ;;
esac; fi
if [ -n "$M" ] && [ -z "$RWB_PROJECT" ]; then
    # a finished program without its source: the test's game, compiled here
    RWB_PROJECT=$W/game
    mkdir -p "$RWB_PROJECT/.vscode"
    cp "$EXT/test/integration/investigate_game.c" "$W/game.c"
    if [ $M = apple2 ]; then
        CC65_HOME=$FAMILY/$KIT/opt/cc65/share/cc65 "$FAMILY/$KIT/opt/cc65/bin/cl65" -t $T -C apple2enh-system.cfg -O -o "$W/GAME.SYSTEM" "$W/game.c"
        make -s -C "$FAMILY/$KIT" disk PROGRAM="$W/GAME.SYSTEM" IMAGE="$RWB_PROJECT/$P" > "$W/build.log" 2>&1 || { echo "itest: the disk was not made"; cat "$W/build.log"; exit 1; }
    else
        CC65_HOME=$FAMILY/$KIT/opt/cc65/share/cc65 "$FAMILY/$KIT/opt/cc65/bin/cl65" -t $T -O -o "$RWB_PROJECT/$P" "$W/game.c"
    fi
    printf '{ "retroworkbench": "0.1", "name": "Investigator test", "machines": { "%s": { "program": "%s" } } }\n' $M $P > "$RWB_PROJECT/retroworkbench.json"
    printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$RWB_PROJECT/.vscode/settings.json"
fi
case "$RWB_INSPECT" in
    chips_amiga) M=amiga; KIT=development-kit-amiga-and-fujinet; P=build/chips ;;
    chips_c64) M=c64; KIT=development-kit-c64-and-fujinet; P=chips.prg ;;
    chips_apple2) M=apple2; KIT=development-kit-apple2-and-fujinet; P=chips.po ;;
    chips_pc) M=pc; KIT=development-kit-pc-and-fujinet; P=chips.img ;;
    chips_ql) M=ql; KIT=development-kit-ql-and-fujinet; P=build/ql/chips ;;
    chips_zx) M=zx-spectrum; KIT=development-kit-zx-spectrum-and-spectranet; P=chips.tap ;;
    chips_ti) M=ti99-4a; KIT=development-kit-ti99-4a-and-tipi; P=CHIPS1 ;;
    chips_st) M=atari-st; KIT=development-kit-atari-st-and-sting; P=build/CHIPS.TOS ;;
    *) M= ;;
esac
if [ -n "$M" ] && [ -z "$RWB_PROJECT" ]; then
    # a project of that kit with the test's core/main.c, built here
    RWB_PROJECT=$W/chips-project
    [ -d "$RWB_PROJECT/platforms/$M" ] || make -s -C "$FAMILY/$KIT" new DIR="$RWB_PROJECT" NAME=chips > "$W/new.log"
    SRC=$EXT/test/integration/$RWB_INSPECT.c
    [ -f "$SRC" ] || SRC=$EXT/test/integration/chips_four.c
    cp "$SRC" "$RWB_PROJECT/core/main.c"
    make -s -C "$RWB_PROJECT/platforms/$M" DEV="$FAMILY/$KIT" > "$W/build.log" 2>&1 || { echo "itest: the test program was not built"; cat "$W/build.log"; exit 1; }
    printf '{ "retroworkbench": "0.1", "name": "Chips test", "machines": { "%s": { "dir": "platforms/%s", "program": "platforms/%s/%s" } } }\n' $M $M $M $P > "$RWB_PROJECT/retroworkbench.json"
    mkdir -p "$RWB_PROJECT/.vscode"
    printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$RWB_PROJECT/.vscode/settings.json"
fi
if [ "$RWB_INSPECT" = help ] && [ -z "$RWB_PROJECT" ]; then
    RWB_PROJECT=$W/help-project; L=
    SET="atari-xl:atari-xl-and-fujinet:help.xex c64:c64-and-fujinet:help.prg apple2:apple2-and-fujinet:help.po"
    [ "$RWB_HELP" = z80 ] && SET="cpc:cpc-and-m4:HELP.BIN zx-spectrum:zx-spectrum-and-spectranet:help.tap"
    [ "$RWB_HELP" = 68000 ] && SET="atari-st:atari-st-and-sting:build/HELP.TOS amiga:amiga-and-fujinet:build/help ql:ql-and-fujinet:build/ql/help"
    [ "$RWB_HELP" = ti ] && SET="ti99-4a:ti99-4a-and-tipi:HELP1"
    [ "$RWB_HELP" = pc ] && SET="pc:pc-and-fujinet:help.img"
    mkdir -p "$W/library/books" "$RWB_PROJECT/.vscode"
    printf '%%PDF-1.4\n' > "$W/library/books/Commodore 64 Programmer's Reference Guide.pdf"
    for x in $SET; do
        m=${x%%:*}; k=${x#*:}; p=${k#*:}; k=$FAMILY/development-kit-${k%:*}
        [ -d "$RWB_PROJECT/platforms/$m" ] || make -s -C "$k" new DIR="$RWB_PROJECT" NAME=help >> "$W/new.log"
        make -s -C "$RWB_PROJECT/platforms/$m" DEV="$k" >> "$W/build.log" 2>&1 || { echo "itest: $m was not built"; cat "$W/build.log"; exit 1; }
        L="$L${L:+, }\"$m\": { \"dir\": \"platforms/$m\", \"program\": \"platforms/$m/$p\" }"
    done
    printf '{ "retroworkbench": "0.1", "name": "Help test", "machines": { %s } }\n' "$L" > "$RWB_PROJECT/retroworkbench.json"
    printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$RWB_PROJECT/.vscode/settings.json"
fi
if [ "$RWB_INSPECT" = updates ]; then
    RWB_PROJECT=$W/updates
    rm -rf "$W/updates" "$W/workbench"
    mkdir -p "$W/updates/kits" "$W/updates/.vscode" "$W/updates/workbench/repo"
    for x in zx-spectrum-and-spectranet:v1.11 amiga-and-fujinet:v1.10; do
        d=$W/updates/kits/development-kit-${x%:*}
        git clone -q "$FAMILY/development-kit-${x%:*}" "$d"
        git -C "$d" -c advice.detachedHead=false checkout -q "${x#*:}"
    done
    git -C "$W/updates/kits/development-kit-zx-spectrum-and-spectranet" remote set-url origin https://github.com/joergr72idb/development-kit-zx-spectrum-and-spectranet.git
    # a workbench 0.1.999: a repository with that tag, and the package with that number
    U=$W/updates/workbench
    git -C "$U/repo" init -q
    git -C "$U/repo" -c user.name=itest -c user.email=itest@example.com commit -q --allow-empty -m test
    git -C "$U/repo" tag v0.1.999
    python3 -I - "$(ls -t "$EXT"/dist/*.vsix "$EXT"/../dist/*.vsix 2>/dev/null | head -1)" "$U/retro-workbench-0.1.999.vsix" <<'PY'
import re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as a, zipfile.ZipFile(sys.argv[2], "w", zipfile.ZIP_DEFLATED) as b:
    for n in a.namelist():
        d = a.read(n)
        if n == "extension/package.json": d = re.sub(rb'"version": "[^"]+"', b'"version": "0.1.999"', d, count=1)
        if n == "extension.vsixmanifest": d = re.sub(rb'(<Identity[^>]*Version=")[^"]+', rb'\g<1>0.1.999', d)
        b.writestr(n, d)
PY
    python3 -I -c 'import hashlib, sys; print(hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest() + "  retro-workbench-0.1.999.vsix")' "$U/retro-workbench-0.1.999.vsix" > "$U/SHA256SUMS"
    printf '{ "retroworkbench": "0.1", "name": "Update test", "machines": {} }\n' > "$RWB_PROJECT/retroworkbench.json"
    printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false, "retroWorkbench.checkForUpdates": false }\n' "$W/updates/kits" > "$RWB_PROJECT/.vscode/settings.json"
fi
if [ -n "$RWB_SERVER" ] && [ -z "$RWB_PROJECT" ]; then
    RWB_PROJECT=$W/$RWB_SERVER
    [ ! -e "$RWB_PROJECT" ] || { echo "itest: $RWB_PROJECT is there already: take another work folder" >&2; exit 2; }
    sh "$EXT/tools/node.sh" "$EXT/test/integration/server_project.js" "$RWB_SERVER" "$RWB_PROJECT" "$FAMILY" || exit 1
fi
if [ -n "$RWB_PROJECT" ]; then
    # a real project (RWB_PROJECT=folder): kits found as in daily use, every target built and shot
    PROJECT=$(cd "$RWB_PROJECT" && pwd)
    [ -f "$PROJECT/retroworkbench.json" ] || { echo "itest: no retroworkbench.json in $PROJECT" >&2; exit 2; }
else
PROJECT=$W/project
rm -rf "$W/project"
mkdir -p "$W/project/.vscode"
K=$FAMILY/development-kit
cat > "$W/project/retroworkbench.json" <<JSON
{
  "retroworkbench": "0.1",
  "name": "Integration test",
  "shot": { "ms": 6000, "keys": "" },
  "machines": {
    "c64":      { "build": "cp $K-c64-and-fujinet/build/hello-c.prg c64.prg", "program": "c64.prg" },
    "atari-xl": { "build": "cp $K-atari-xl-and-fujinet/build/hello-c.xex xl.xex", "program": "xl.xex" },
    "atari-st": { "build": "cp $K-atari-st-and-sting/build/HELLO.TOS HELLO.TOS", "program": "HELLO.TOS", "shot": { "ms": 10000 } },
    "ql":       { "build": "cp $K-ql-and-fujinet/build/ql/hello hello", "program": "hello" },
    "vic20":    { "program": "vic.prg" }
  }
}
JSON
printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$W/project/.vscode/settings.json"
fi
# a screen of its own: the test's windows do not take the focus from whoever works here
HIDDEN=
if [ -z "$RWB_VISIBLE" ] && [ "$(uname)" = Linux ]; then
    N=77
    while [ -e "/tmp/.X11-unix/X$N" ] || [ -e "/tmp/.X$N-lock" ]; do N=$((N + 1)); done
    if command -v Xvnc > /dev/null; then Xvnc ":$N" -geometry 1600x1000 -depth 24 -rfbport -1 -nolisten tcp > "$W/screen.log" 2>&1 & HIDDEN=$!
    elif command -v Xvfb > /dev/null; then Xvfb ":$N" -screen 0 1600x1000x24 -nolisten tcp > "$W/screen.log" 2>&1 & HIDDEN=$!
    else echo "itest: no Xvnc and no Xvfb: VS Code opens on the desktop"; fi
fi
if [ -n "$HIDDEN" ]; then
    trap 'kill "$HIDDEN" 2> /dev/null || true' EXIT
    for _ in 1 2 3 4 5 6 7 8 9 10; do [ -e "/tmp/.X11-unix/X$N" ] && break; sleep 0.3; done
    kill -0 "$HIDDEN" 2> /dev/null || { echo "itest: the hidden screen did not start (RWB_VISIBLE=1: on the desktop)"; cat "$W/screen.log"; exit 1; }
    export DISPLAY=":$N" XDG_SESSION_TYPE=x11
    unset WAYLAND_DISPLAY
fi
# RWB_SCREENSHOT=file.png (with RWB_PROJECT): VS Code as an X11 window (Xwayland), the Retro
# Workbench view + project file + shots panel, captured with ImageMagick's import
SHOTARGS=
if [ -n "$RWB_SCREENSHOT" ]; then
    [ -n "$RWB_PROJECT" ] || { echo "itest: RWB_SCREENSHOT needs RWB_PROJECT" >&2; exit 2; }
    command -v import >/dev/null && command -v xwininfo >/dev/null || { echo "itest: needs ImageMagick (import) and xwininfo" >&2; exit 2; }
    SHOTARGS=--ozone-platform=x11
    rm -f "$W/ready" "$W/done"
    mkdir -p "$W/user/User"
    cat > "$W/user/User/settings.json" <<JSON
{ "window.newWindowDimensions": "maximized", "workbench.startupEditor": "none",
  "workbench.secondarySideBar.defaultVisibility": "hidden", "chat.disableAIFeatures": true,
  "workbench.tips.enabled": false, "window.commandCenter": false, "workbench.colorTheme": "Default Dark Modern" }
JSON
    (   for i in $(seq 1 600); do [ -f "$W/ready" ] && break; sleep 1; done
        id=$(xwininfo -root -tree | grep -i 'Extension Development Host' | grep -v '"Extension Development Host"' | head -1 | awk '{print $1}')
        [ -n "$id" ] && import -window "$id" "$RWB_SCREENSHOT" && echo "screenshot: $RWB_SCREENSHOT"
        touch "$W/done" ) &
fi
# cut off (timeout, Ctrl+C): close the window of this run too; VS Code writes its process id into code.lock
close_window() {
    pid=$(cat "$W/user/code.lock" 2>/dev/null)
    case "$(ps -o args= -p "${pid:-0}" 2>/dev/null)" in *extensionTestsPath=*) kill "$pid" ;; esac
    echo "itest: stopped, its VS Code window closed" >&2
    exit 130
}
trap close_window INT TERM
RWB_SCREENSHOT_MODE=${RWB_SCREENSHOT:+1} RWB_READY_FILE="$W/ready" RWB_DONE_FILE="$W/done" \
RWB_EXTENSIONS="$W/extensions" RWB_INSPECT=$RWB_INSPECT RWB_INSTALLED=${RWB_VSIX:+$W/extensions} RWB_PROJECT_MODE=${RWB_PROJECT:+1} RESULT_FILE="$W/result.json" "$CODE" $SHOTARGS --wait --new-window --disable-workspace-trust --skip-welcome --skip-release-notes \
  --user-data-dir "$W/user" --extensions-dir "$W/extensions" \
  --extensionDevelopmentPath="$DEV" --extensionTestsPath="$EXT/test/integration/index.js" "$PROJECT" \
  > "$W/vscode.log" 2>&1 &
wait $! || true
[ -f "$W/result.json" ] || { echo "itest: no result (see $W/vscode.log)"; tail -20 "$W/vscode.log"; exit 1; }
python3 -I -c '
import json, sys
r = json.load(open(sys.argv[1]))
for s in r:
    print("PASS" if s["ok"] else "FAIL", str(s["ms"]).rjust(6), "ms", s["name"])
    text = s.get("detail") or s.get("error") or ""
    for line in str(text).splitlines()[:24]: print("        ", line)
sys.exit(0 if all(s["ok"] for s in r) else 1)' "$W/result.json"
