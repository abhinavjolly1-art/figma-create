#!/bin/bash
set -euo pipefail

# Only needed for Claude Code on the web, where the container is fresh each session.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

# --- video-use skill dependencies ---
# ffmpeg/ffprobe: required by the video-use skill's cut/grade/render pipeline.
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq ffmpeg
fi

# Python deps for helpers/ (grade.py, render.py, timeline_view.py, pack_transcripts.py).
# transcribe.py / transcribe_batch.py additionally need ELEVENLABS_API_KEY, which is
# intentionally not configured here — no audio/transcription setup.
PY_DEPS="requests librosa matplotlib pillow numpy"
if command -v uv >/dev/null 2>&1; then
  uv pip install --system $PY_DEPS
else
  pip3 install --break-system-packages $PY_DEPS
fi

echo "video-use dependencies ready: $(ffmpeg -version | head -1)"
