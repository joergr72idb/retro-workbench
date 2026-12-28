#!/bin/sh
# Copies the shared start of a new project (template/core/: main.c, retro_platform.h; and
# template/update-core.sh, which make new runs) into every
# development kit next to this repository that has make new (commands.new in its retrokit.json).
# The kits carry their own copy so that each one works alone; the unit test checks they are equal.
#   tools/sync-template.sh          copy, then show which kits changed (git status per kit)
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
FAMILY=$(cd "$HERE/.." && pwd)
for k in "$FAMILY"/development-kit-*/; do
    [ -f "$k/retrokit.json" ] || continue
    core=$(python3 -I -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d.get("template",{}).get("core","") if d.get("commands",{}).get("new") else "")' "$k/retrokit.json")
    [ -n "$core" ] || continue
    mkdir -p "$k/$core"
    cp "$HERE"/template/core/* "$k/$core/"
    cp "$HERE/template/update-core.sh" "$k/$core/../"
    printf '%-45s %s\n' "$(basename "$k")" "$(git -C "$k" status --short -- "$core" | wc -l | tr -d ' ') changed file(s) in $core"
done
