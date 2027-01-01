#!/bin/sh
# get-kits.sh - clone the retro development kits, each at its newest version tag (a tested set),
# the same way the workbench's Get kits does. Run it again later: kits that are there already are
# moved to their newest tag (unless they have local changes).
#
#   sh get-kits.sh [FOLDER]              all ten kits into FOLDER (default: ~/retro)
#   KITS="c64 cpc" sh get-kits.sh        only these kits: atari-xl c64 apple2 cpc atari-st pc ql
#                                        zx-spectrum amiga ti99-4a
#   PROJECTS=1 sh get-kits.sh            also the projects Quest of the Four and Retro Game Battle
#
# Afterwards, in each kit: tools/setup-linux.sh (it prints the apt packages it needs), make check.
# On macOS every kit has tools/setup-macos.sh instead, except the TI-99/4A's: Linux only for now.
set -e
# not as root (or with sudo): everything made here would belong to root, and every later run as
# your own user fails with "Permission denied". RETRO_ALLOW_ROOT=1: a container with only root.
if [ "$(id -u)" = 0 ] && [ "${RETRO_ALLOW_ROOT:-}" != 1 ]; then
    echo "Please run this as your normal user, not as root or with sudo: files made as root block" >&2
    echo "every later run. Only the sudo lines this script prints (packages) need sudo." >&2
    echo "(A container that only has root: RETRO_ALLOW_ROOT=1.)" >&2
    exit 1
fi

DIR="${1:-$HOME/retro}"
GH=https://github.com/joergr72idb
ALL="atari-xl-and-fujinet c64-and-fujinet apple2-and-fujinet cpc-and-m4 atari-st-and-sting
     pc-and-fujinet ql-and-fujinet zx-spectrum-and-spectranet amiga-and-fujinet
     ti99-4a-and-tipi"

command -v git >/dev/null || { echo "git is missing: sudo apt install git"; exit 1; }
case "$DIR" in /mnt/*)
    echo "$DIR is on a Windows drive: slow, and the setups need Linux file permissions."
    echo "Use a folder in the Linux home instead, e.g. ~/retro"; exit 1 ;;
esac
mkdir -p "$DIR"

# the newest tag vN, vN.N, ... (numeric order: v1.10 after v1.9); empty if the repo has none
newest_tag() {
    git ls-remote --tags --refs "$1" 2>/dev/null | sed 's#.*refs/tags/##' \
        | grep -E '^v[0-9]+(\.[0-9]+)*$' | sort -V | tail -1
}

get() {  # get <repo name>
    url="$GH/$1.git"
    tag=$(newest_tag "$url")
    if [ -d "$DIR/$1/.git" ]; then
        if [ -n "$(git -C "$DIR/$1" status --porcelain --untracked-files=no)" ]; then
            echo "$1: has local changes - left as it is"; return
        fi
        git -C "$DIR/$1" fetch -q --tags origin
        if [ -n "$tag" ]; then
            git -C "$DIR/$1" -c advice.detachedHead=false checkout -q "$tag"
            echo "$1: at $tag"
        else
            git -C "$DIR/$1" pull -q --ff-only 2>/dev/null || true
            echo "$1: newest state (no tags)"
        fi
    elif [ -e "$DIR/$1" ]; then
        echo "$1: $DIR/$1 exists but is no git clone - left as it is"
    elif [ -n "$tag" ]; then
        git clone -q "$url" "$DIR/$1"       # then the tag (clone --branch warns about annotated tags)
        git -C "$DIR/$1" -c advice.detachedHead=false checkout -q "$tag"
        echo "$1: cloned at $tag"
    else
        git clone -q "$url" "$DIR/$1"
        echo "$1: cloned (newest state, no tags)"
    fi
}

# a machine name (as in the repository names) -> the kit's repository
kit_repo() {
    case "$1" in
    development-kit-*) echo "$1" ;;
    *-and-*)           echo "development-kit-$1" ;;
    *) for r in $ALL; do
           case "$r" in "$1"-and-*) echo "development-kit-$r"; return ;; esac
       done
       echo "unknown kit: $1 (atari-xl c64 apple2 cpc atari-st pc ql zx-spectrum amiga ti99-4a)" >&2
       return 1 ;;
    esac
}

for k in ${KITS:-$ALL}; do
    r=$(kit_repo "$k") || exit 1
    get "$r"
done
if [ -n "${PROJECTS:-}" ]; then
    get quest-of-the-four
    get retro-game-battle
fi

echo
echo "Next, in each kit folder: tools/setup-linux.sh, then make check (\"the kit is ready\")."
echo "Old ZIP downloads (folders ending in -main) are not touched: delete them when the clones work."
