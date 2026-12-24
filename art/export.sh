#!/bin/sh
# Trims each render to its edges, pads it back to a square, and writes the web image.
# sh art/export.sh RENDER_DIR
set -e
out="$(dirname "$0")/../web/public/food"; mkdir -p "$out"
for f in "$1"/*.png; do
  convert "$f" -trim +repage -resize 560x560 -background none -gravity center -extent 576x576 -quality 84 -define webp:alpha-quality=90 "$out/$(basename "$f" .png).webp"
done
