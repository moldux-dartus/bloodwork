#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
FRAMES_DIR="/tmp/gym_video_frames"
OUT_MP4="out/bloodwork_showcase.mp4"
JOBS="$(nproc)"

rm -rf "$FRAMES_DIR"
mkdir -p "$FRAMES_DIR" out

echo "1/4 Building Blood video generator..."
"${BLOOD:-blood}" build

echo "2/4 Generating dark techno soundtrack + 900 SVG frames..."
./gym_tracker_video

echo "3/4 Rasterizing 1920x1080 PNG frames with rsvg-convert ($JOBS workers)..."
find "$FRAMES_DIR" -maxdepth 1 -name 'f*.svg' | sort | xargs -P "$JOBS" -I{} bash -c '
  svg="$1"
  png="${svg%.svg}.png"
  rsvg-convert -w 1920 -h 1080 "$svg" -o "$png"
' _ {}

echo "4/4 Encoding Twitter-ready 1080p60 H.264+AAC MP4..."
ffmpeg -y -hide_banner -loglevel warning \
  -framerate 60 \
  -i "$FRAMES_DIR/f%04d.png" \
  -i out/bloodwork_techno_15s.wav \
  -c:v libx264 -pix_fmt yuv420p -crf 17 -preset medium -profile:v high \
  -c:a aac -b:a 192k -ar 48000 \
  -movflags +faststart \
  -shortest \
  "$OUT_MP4"

echo "Cleaning temporary frames..."
rm -rf "$FRAMES_DIR"

echo "DONE -> $(pwd)/$OUT_MP4"
ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt -of compact "$OUT_MP4"
