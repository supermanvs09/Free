#!/bin/sh
# sh shots.sh <folder of Mixkit clips, named <id>.mp4> <out folder>
# Pulls the stretch of each clip the film uses, at 30 fps and 1920x1080; film.html grades them in the page.
# Clips (Mixkit free licence): 42343 46635 4915 42342 41642 41643 43527 23016 42664 23380 23268
set -e; SRC=$1; OUT=$2
for spec in 42343:6:7 46635:1:6 4915:3:6 42342:4:7 41642:1:6 41643:0:5 43527:0:6 23016:3:7 42664:1:7 23380:4:7 23268:4:7; do
  IFS=: read id ss d <<EOT
$spec
EOT
  mkdir -p "$OUT/$id"; ffmpeg -v error -y -ss "$ss" -t "$d" -i "$SRC/$id.mp4" -vf "fps=30,scale=1920:1080:flags=lanczos" -q:v 4 "$OUT/$id/%03d.jpg"
done
