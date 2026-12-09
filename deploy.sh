#!/bin/sh
# Publish: ./deploy.sh "What changed"
# Stamps version.json (the iPad reloads itself when it changes), runs the tests, commits and pushes.
# GitHub Pages serves the main branch, live in about a minute.
set -e
cd "$(dirname "$0")"
node --test tests/logic.test.mjs
echo "{ \"version\": \"$(date -u +%Y.%m.%d-%H%M%S)\" }" > version.json
git add -A
git commit -m "${1:-Update}"
git push
