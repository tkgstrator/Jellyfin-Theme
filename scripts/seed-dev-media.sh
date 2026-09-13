#!/usr/bin/env bash
# Fill media/ with throwaway media so the dev Jellyfin has something to render.
#
# The files are a couple of seconds of black video / silence each. Titles are real
# so that Jellyfin's bundled metadata providers pull actual posters and covers,
# which is what makes the theme judgeable at all.
#
# ffmpeg comes from the Jellyfin image; the dev container has none.
#
#   ./scripts/seed-dev-media.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER="${JELLYFIN_CONTAINER:-theme-jellyfin}"
FFMPEG="/usr/lib/jellyfin-ffmpeg/ffmpeg"
MEDIA="$ROOT/media"

ff() {
  docker exec "$CONTAINER" "$FFMPEG" -hide_banner -loglevel error -y "$@"
}

video() { # video <container-path>
  ff -f lavfi -i "color=c=0x0a0a0a:s=640x360:d=2:r=12" \
    -f lavfi -i "anullsrc=r=48000:cl=stereo" \
    -shortest -t 2 \
    -c:v libx264 -preset ultrafast -pix_fmt yuv420p \
    -c:a aac -b:a 64k \
    "$1"
}

song() { # song <container-path> <title> <artist> <album> <track>
  ff -f lavfi -i "anullsrc=r=44100:cl=stereo" -t 3 \
    -c:a libmp3lame -b:a 64k \
    -metadata "title=$2" -metadata "artist=$3" -metadata "album=$4" \
    -metadata "album_artist=$3" -metadata "track=$5" \
    "$1"
}

echo "==> movies"
while IFS= read -r title; do
  [ -n "$title" ] || continue
  mkdir -p "$MEDIA/movies/$title"
  [ -f "$MEDIA/movies/$title/$title.mp4" ] && continue
  echo "    $title"
  video "/media/movies/$title/$title.mp4"
done <<'EOF'
Inception (2010)
The Matrix (1999)
Interstellar (2014)
Blade Runner 2049 (2017)
Mad Max Fury Road (2015)
Parasite (2019)
Dune (2021)
The Dark Knight (2008)
Arrival (2016)
Whiplash (2014)
Spirited Away (2001)
Everything Everywhere All at Once (2022)
EOF

echo "==> shows"
while IFS= read -r line; do
  [ -n "$line" ] || continue
  show="${line%%|*}"
  episodes="${line##*|}"
  for n in $(seq 1 "$episodes"); do
    ep="$(printf '%s S01E%02d' "$show" "$n")"
    mkdir -p "$MEDIA/shows/$show/Season 01"
    [ -f "$MEDIA/shows/$show/Season 01/$ep.mp4" ] && continue
    echo "    $ep"
    video "/media/shows/$show/Season 01/$ep.mp4"
  done
done <<'EOF'
Breaking Bad|4
Stranger Things|4
Severance|3
The Bear|3
EOF

echo "==> music"
while IFS= read -r line; do
  [ -n "$line" ] || continue
  artist="$(printf '%s' "$line" | cut -d'|' -f1)"
  album="$(printf '%s' "$line" | cut -d'|' -f2)"
  tracks="$(printf '%s' "$line" | cut -d'|' -f3)"
  n=0
  printf '%s\n' "$tracks" | tr ';' '\n' | while IFS= read -r track; do
    n=$((n + 1))
    file="$(printf '%02d %s' "$n" "$track")"
    mkdir -p "$MEDIA/music/$artist/$album"
    [ -f "$MEDIA/music/$artist/$album/$file.mp3" ] && continue
    echo "    $artist - $album - $track"
    song "/media/music/$artist/$album/$file.mp3" "$track" "$artist" "$album" "$n"
  done
done <<'EOF'
Daft Punk|Discovery|One More Time;Aerodynamic;Digital Love;Harder Better Faster Stronger;Crescendolls
Radiohead|In Rainbows|15 Step;Bodysnatchers;Nude;Weird Fishes;All I Need
Fleetwood Mac|Rumours|Second Hand News;Dreams;Never Going Back Again;Don't Stop;Go Your Own Way
Kendrick Lamar|good kid m.A.A.d city|Sherane;Bitch Don't Kill My Vibe;Backseat Freestyle;Money Trees;Poetic Justice
Tame Impala|Currents|Let It Happen;Nangs;The Moment;Yes I'm Changing;Eventually
Bill Evans|Waltz for Debby|My Foolish Heart;Waltz for Debby;Detour Ahead;My Romance;Some Other Time
EOF

echo "==> album covers"
# Jellyfin's music providers do not match files this synthetic, and a music library
# without covers says nothing about an Apple Music-like theme. Pull the real cover
# next to the tracks instead; local artwork wins over providers.
find "$MEDIA/music" -mindepth 2 -maxdepth 2 -type d | while IFS= read -r dir; do
  [ -f "$dir/folder.jpg" ] && continue
  album="$(basename "$dir")"
  artist="$(basename "$(dirname "$dir")")"
  term="$(printf '%s %s' "$artist" "$album" | tr -c '[:alnum:]' '+')"
  url="$(curl -sS "https://itunes.apple.com/search?term=$term&entity=album&limit=1" |
    jq -r '.results[0].artworkUrl100 // empty' | sed 's/100x100bb/1000x1000bb/')"
  if [ -z "$url" ]; then
    echo "    no cover for $artist - $album"
    continue
  fi
  echo "    $artist - $album"
  curl -sSL -o "$dir/folder.jpg" "$url"
done

echo "==> done"
find "$MEDIA" -type f \( -name '*.mp4' -o -name '*.mp3' \) | wc -l | xargs printf '    %s media files\n'
