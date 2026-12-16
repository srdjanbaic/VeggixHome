# Veggix Vegas 0.5.2

Electron video-editor prototype for Debian/Linux with a multi-track timeline and FFmpeg export.

## Requirements
- Debian 13 or compatible Linux (x64)
- Node.js 22+ and npm
- FFmpeg and FFprobe: `sudo apt install ffmpeg`

## Install dependencies and run
```bash
npm install
npm start
```

## Build Linux packages
```bash
npm run dist:deb
npm run dist:appimage
npm run dist:linux
```

## Version 0.5.0
- Multi-track video compositing; VIDEO 1 is composited above VIDEO 2.
- Timeline clip selection, drag positioning, trimming, split, duplicate and ripple delete.
- Inspector properties: clip name, position, duration, source in-point and track.
- Video effects rendered by FFmpeg: brightness, contrast, saturation, blur, grayscale and sepia.
- Video fades/dissolves; crossfade-style blends are created by overlapping clips on the timeline.
- Audio clip volume, fade-in and fade-out, with audio mixing during export.
- Preview follows the playhead and switches between clips; playback stops at the end of the final timeline clip.
- Markers, undo/redo, project save/open, autosave recovery and keyboard shortcuts.
- Export formats: MP4 (H.264/AAC), MKV (H.264/AAC) and WebM (VP9/Opus).

## Notes and limitations
This is a prototype, not a replacement for a professional NLE. The preview is a single topmost-video-track monitor, not a full real-time effects compositor. Effects and fades are applied during FFmpeg export; the preview approximates basic image effects. A crossfade-style blend requires the clips to overlap in time. Audio mixing supports dedicated audio tracks and audio embedded in video clips. Project files store absolute media paths, so keep source files in their original locations.
