#!/bin/sh
# Screenshots of the workbench for the docs, from real runs: VS Code as an X11 window (Xwayland),
# captured with ImageMagick's import, with its own settings and extension folders (yours are not
# touched). Needs the kits next to this repository (set up), a desktop session, import, xwininfo.
#   tools/tour.sh OUT_DIR [WORK_DIR]
# writes OUT_DIR/restricted.png (a folder that is not trusted), then, in a new empty project folder:
# get-started.png, new-project-where.png, new-project-machines.png, new-project-done.png,
# verify-all.png and inspector.png (test/integration/tour.js says what each one shows).
set -e
[ -n "$1" ] || { sed -n '5,8p' "$0"; exit 2; }
command -v import >/dev/null && command -v xwininfo >/dev/null || { echo "tour: needs ImageMagick (import) and xwininfo" >&2; exit 2; }
EXT=$(cd "$(dirname "$0")/.." && pwd)
FAMILY=$(cd "$EXT/../.." && pwd)
mkdir -p "$1" && OUT=$(cd "$1" && pwd)
W=${2:-${TMPDIR:-/tmp}/retro-workbench-tour}
mkdir -p "$W" && W=$(cd "$W" && pwd)
CODE=${CODE:-code}

# capture loop: the test writes the picture's name into $W/ready and waits for $W/done.
# A window covered by another one may stop drawing (session's --disable-*background* options work
# against that): a picture that is the same as the one before is taken again, then reported.
capture() {
    while :; do
        [ -f "$W/end" ] && break
        if [ -f "$W/ready" ]; then
            read -r name crop < "$W/ready"; rm -f "$W/ready"
            id=$(xwininfo -root -tree | grep -i 'Extension Development Host' | grep 'hello-retro' | head -1 | awk '{print $1}')
            if [ -n "$id" ]; then
                for try in 1 2 3 4 5 6; do
                    import -window "$id" ${crop:+-crop "$crop"} +repage "$OUT/$name.png"
                    sum=$(convert "$OUT/$name.png" rgb:- | cksum)
                    [ "$sum" = "$prev" ] || break
                    sleep 2
                done
                if [ "$sum" = "$prev" ]; then echo "tour: $name.png shows the picture before it (the window did not draw)" >&2; touch "$W/stale"
                else echo "screenshot: $OUT/$name.png"; fi
                prev=$sum
            else echo "tour: no VS Code window for $name" >&2; touch "$W/stale"; fi
            touch "$W/done"
        fi
        sleep 0.3
    done
}

# one VS Code run: $1 = folder, $2 = tour scene set, then extra VS Code options
session() {
    folder=$1 scenes=$2; shift 2
    rm -rf "$W/user" "$W/extensions"; rm -f "$W/ready" "$W/done" "$W/end" "$W/stale" "$W/result.json"
    mkdir -p "$W/user/User" "$W/extensions"
    cat > "$W/user/User/settings.json" <<JSON
{ "window.newWindowDimensions": "maximized", "workbench.startupEditor": "none",
  "workbench.secondarySideBar.defaultVisibility": "hidden", "chat.disableAIFeatures": true,
  "workbench.tips.enabled": false, "window.commandCenter": false, "workbench.colorTheme": "Default Dark Modern",
  "security.workspace.trust.startupPrompt": "never", "security.workspace.trust.emptyWindow": false,
  "git.enabled": false, "extensions.ignoreRecommendations": true }
JSON
    capture & cap=$!
    RWB_TOUR="$scenes" RWB_READY_FILE="$W/ready" RWB_DONE_FILE="$W/done" RESULT_FILE="$W/result.json" \
    "$CODE" --ozone-platform=x11 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --wait --new-window --skip-welcome --skip-release-notes "$@" \
      --user-data-dir "$W/user" --extensions-dir "$W/extensions" \
      --extensionDevelopmentPath="$EXT" --extensionTestsPath="$EXT/test/integration/tour.js" "$folder" \
      > "$W/vscode-$scenes.log" 2>&1 || true
    touch "$W/end"; wait $cap 2>/dev/null || true
    [ -f "$W/result.json" ] || { echo "tour: no result (see $W/vscode-$scenes.log)"; tail -20 "$W/vscode-$scenes.log"; return 1; }
    python3 -I -c '
import json, sys
ok = True
for s in json.load(open(sys.argv[1])):
    print("PASS" if s["ok"] else "FAIL", str(s["ms"]).rjust(6), "ms", s["name"])
    for line in str(s.get("detail") or s.get("error") or "").splitlines()[:12]: print("        ", line)
    ok = ok and s["ok"]
sys.exit(0 if ok else 1)' "$W/result.json" && [ ! -f "$W/stale" ]
}

# a fresh project folder (rm -rf only ever sees $W/hello-retro); the kits through the setting,
# as a project away from the kits has it after New project
P=$W/hello-retro
rm -rf "$P"; mkdir -p "$P/.vscode"
printf '{ "retroWorkbench.kitFolders": ["%s"], "retroWorkbench.searchNearProject": false }\n' "$FAMILY" > "$P/.vscode/settings.json"

if [ -n "$TOUR_ONLY" ]; then         # while working on tour.js: one scene set, trusted
    session "$P" "$TOUR_ONLY" --disable-workspace-trust; exit
fi
rc=0
session "$P" restricted || rc=1                          # workspace trust on: Restricted Mode
session "$P" main --disable-workspace-trust || rc=1      # trusted: the rest
exit $rc
