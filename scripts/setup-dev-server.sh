#!/usr/bin/env bash
# Take the dev Jellyfin from a fresh volume to "has libraries with artwork", so the
# theme can be looked at. Idempotent: re-running only triggers a rescan.
#
# Run ./scripts/seed-dev-media.sh first. The dev container reaches Jellyfin by
# service name; localhost:8098 is the host-side mapping and is not routable here.
#
#   ./scripts/setup-dev-server.sh
set -euo pipefail

SERVER="${JELLYFIN_URL:-http://jellyfin:8096}"
USERNAME="${JELLYFIN_USER:-dev}"
PASSWORD="${JELLYFIN_PASSWORD:-dev}"
CLIENT_AUTH='MediaBrowser Client="theme-dev", Device="script", DeviceId="theme-dev-script", Version="0.0.0"'

api() { # api <method> <path> [json]
  local method="$1" path="$2" body="${3:-}"
  local auth="$CLIENT_AUTH"
  [ -n "${TOKEN:-}" ] && auth="$CLIENT_AUTH, Token=\"$TOKEN\""
  local args=(-sS -X "$method" "$SERVER$path" -H "Authorization: $auth")
  [ -n "$body" ] && args+=(-H 'Content-Type: application/json' -d "$body")
  curl "${args[@]}"
}

wizard_done() {
  curl -sS "$SERVER/System/Info/Public" | grep -q '"StartupWizardCompleted":true'
}

if wizard_done; then
  echo "==> wizard already completed"
else
  echo "==> running the startup wizard"
  api POST /Startup/Configuration \
    '{"UICulture":"en-US","MetadataCountryCode":"US","PreferredMetadataLanguage":"en"}' >/dev/null
  api GET /Startup/User >/dev/null
  api POST /Startup/User "$(printf '{"Name":"%s","Password":"%s"}' "$USERNAME" "$PASSWORD")" >/dev/null
  api POST /Startup/RemoteAccess \
    '{"EnableRemoteAccess":true,"EnableAutomaticPortMapping":false}' >/dev/null
  api POST /Startup/Complete >/dev/null
  echo "    user '$USERNAME' created"
fi

echo "==> authenticating"
TOKEN="$(api POST /Users/AuthenticateByName \
  "$(printf '{"Username":"%s","Pw":"%s"}' "$USERNAME" "$PASSWORD")" |
  sed -n 's/.*"AccessToken":"\([^"]*\)".*/\1/p')"
[ -n "$TOKEN" ] || { echo "authentication failed" >&2; exit 1; }

library() { # library <name> <collectionType> <container-path>
  local name="$1" type="$2" path="$3"
  if api GET /Library/VirtualFolders | grep -q "\"Name\":\"$name\""; then
    echo "    $name exists"
    return
  fi
  echo "    $name"
  api POST "/Library/VirtualFolders?name=$name&collectionType=$type&refreshLibrary=false" \
    "$(printf '{"LibraryOptions":{"PathInfos":[{"Path":"%s"}],"EnableRealtimeMonitor":false,"SaveLocalMetadata":true}}' "$path")" >/dev/null
}

echo "==> libraries"
library Movies movies /media/movies
library Shows tvshows /media/shows
library Music music /media/music

echo "==> scanning"
api POST /Library/Refresh >/dev/null
echo "    triggered; artwork downloads take a minute"
