#!/bin/sh
# Publish: ./deploy.sh "What changed (commit message)" ["Short note shown on the iPad"]
# Stamps version.json (the iPad reloads itself when it changes), runs the tests, commits and pushes.
# GitHub Pages serves the main branch, live in about a minute.
set -e
cd "$(dirname "$0")"
node --test tests/logic.test.mjs
# The note is shown on the iPad after it updates ("✨ Updated · …"), so write it for the family, not for code.
node -e "require('fs').writeFileSync('version.json', JSON.stringify({ version: process.argv[1], note: process.argv[2] }, null, 1))" "$(date -u +%Y.%m.%d-%H%M%S)" "${2:-$1}"
git add -A
git commit -m "${1:-Update}"
git push
