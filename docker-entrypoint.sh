#!/bin/sh
# Refresh yt-dlp on every container start; never block startup if the network is down.
if [ "${INSTANOTES_UPDATE_YTDLP:-true}" = "true" ]; then
  timeout 90 /opt/yt-dlp/bin/pip install --no-cache-dir -q -U yt-dlp >/dev/null 2>&1 \
    && echo "[instanotes] yt-dlp $(/opt/yt-dlp/bin/yt-dlp --version)" \
    || echo "[instanotes] yt-dlp update skipped; using $(/opt/yt-dlp/bin/yt-dlp --version)"
fi
exec "$@"
