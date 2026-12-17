#!/bin/sh
# Runs Node: a node on the PATH, else the Node inside VS Code (Electron as Node), so the tests
# need nothing installed beyond VS Code.
if command -v node >/dev/null 2>&1; then exec node "$@"; fi
for e in "$VSCODE_ELECTRON" /snap/code/current/usr/share/code/code /usr/share/code/code \
         "/Applications/Visual Studio Code.app/Contents/MacOS/Electron" \
         "/Applications/Visual Studio Code.app/Contents/MacOS/Code"; do
    if [ -n "$e" ] && [ -x "$e" ]; then ELECTRON_RUN_AS_NODE=1 exec "$e" "$@"; fi
done
echo "node.sh: no node and no VS Code found (set VSCODE_ELECTRON to VS Code's binary)" >&2
exit 1
