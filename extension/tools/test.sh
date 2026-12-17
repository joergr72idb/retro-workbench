#!/bin/sh
# Unit tests (no VS Code window): tools/test.sh
cd "$(dirname "$0")/.." && exec tools/node.sh --test test/unit/*.test.js
