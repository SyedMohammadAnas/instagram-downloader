#!/bin/bash
# Sign the Firefox build as an unlisted add-on (installable permanently, not listed on AMO).
# Needs WEB_EXT_API_KEY / WEB_EXT_API_SECRET (addons.mozilla.org → Developer Hub → Manage API Keys),
# from the environment or ~/.config/instanotes/amo.env. AMO refuses re-uploads of a version it has
# already signed, so bump "version" in src/manifest.json before signing again.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${WEB_EXT_API_KEY:-}" ] && [ -f "$HOME/.config/instanotes/amo.env" ]; then
  set -a; . "$HOME/.config/instanotes/amo.env"; set +a
fi
: "${WEB_EXT_API_KEY:?set WEB_EXT_API_KEY (JWT issuer)}"
: "${WEB_EXT_API_SECRET:?set WEB_EXT_API_SECRET (JWT secret)}"
node build.mjs
npx --yes web-ext sign --channel=unlisted --source-dir dist/firefox --artifacts-dir dist/signed \
  --approval-timeout 900000
ls -la dist/signed
