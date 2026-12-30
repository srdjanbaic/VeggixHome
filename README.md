# Veggix Home 0.9.9

**Version 0.9.9** — no more black overlay (picture in picture) clips, exact clip-to-clip snapping at any zoom, frame-accurate placing when zoomed in, zoom stays on the playhead, gentler magnetic snapping, thumbnails at the start of every clip on the timeline, sharper thumbnails, Split only on the selected clip, the timeline no longer jumps back to the playhead while editing, and no more black frames between clips in exports; 0.9.4 added Render Preview for a selected part of the timeline, a dialog that asks to save the project when the window is closed, Stop works in the rendered preview, and the video follows the playhead when you jump back during playback; 0.9.3 added keyframes for text clips (position and opacity) and Ctrl+D while typing; 0.9.2 made undo/redo refresh the preview; 0.9.1 had English-only interface messages and a corrected version label; 0.9.0 added multi-select, clip speed and transform, export presets, media cache and proxy preview. See the [changelog](CHANGELOG.md).

Veggix Home is a multi-track desktop video editor built with Electron, JavaScript, MLT and FFmpeg.

Designed for Linux, it provides a timeline-based editing workflow for video, audio, images, colors and text.

## Video tutorials

- [Part 1 – Quick start: import, timeline, effects, export](https://www.youtube.com/watch?v=QzfLZBCGmhU)

## What's new in 0.9.0

- Multi-selection and clip copy / cut / paste.
- Clip speed (0.25×–4×), reverse, and a Transform / Crop section in the Inspector.
- Export presets: YouTube, Web 720p, Vertical, Square, Audio only (MP3 / WAV) and Animated GIF.
- Disk cache for thumbnails, waveforms and proxies, plus proxy preview for heavy videos.
- Error log, safer project saving and automatic migration of older projects.
- Automatic `.deb` / AppImage builds on GitHub.

Full list: [CHANGELOG.md](CHANGELOG.md).

## Features

### Timeline and editing
- Multi-track video, audio, image, color and text layers.
- Clip selection, positioning, trimming, splitting and duplication.
- Multi-selection: Ctrl+click or drag a box on empty track space; move, delete, ripple delete, split and duplicate several clips at once.
- Transform in the Inspector: position, scale (5–400%), rotation, horizontal/vertical flip and crop. Position and scale can also be animated with keyframes (also volume, opacity and color). Text clips can be animated too: position and opacity. Crop and different X/Y scale need the FFmpeg renderer; MLT reports them as unsupported. Clips with a transform have no black letterbox bars, so the track below shows through (picture-in-picture).
- Clip speed (0.25×–4×, slow motion and fast forward, audio follows with pitch kept) and reverse, set in the Inspector. Slowing a clip makes it longer, speeding it up makes it shorter. Reverse preview is choppy; export and Render Preview are smooth (limit 10 s per video clip). Speed and reverse need the FFmpeg renderer; the MLT renderer reports them as unsupported.
- Export presets in the Render dialog: YouTube 1080p, Web 720p (small MP4), Vertical 1080×1920 (TikTok / Reels / Shorts), Square 1080×1080, Audio only (MP3 192 kbps or lossless WAV; mixes audio clips and the sound of video clips) and Animated GIF (480 px, 15 FPS, up to 60 s). Video presets set the output size and quality; text sizes scale with the output size. Audio and GIF presets use the FFmpeg renderer.
- Copy, cut and paste clips (Ctrl+C / Ctrl+X / Ctrl+V) at the playhead, keeping relative timing and tracks. Ctrl+A selects all.
- Track ordering and track management.
- Undo and redo.
- Timeline markers.
- Project save and open.
- Autosave and session recovery.
- Improved magnetic snapping with snap locking.

### Preview and playback
- Timeline-based preview playback.
- Multiple simultaneous video layers.
- Synchronized timeline playback.
- Frame-by-frame navigation with synchronized frame counter.
- Render Preview of the whole project or of a selected range (Shift+drag on the time ruler, or press `I` / `O` at the playhead; double-click the ruler or click the range label to clear it).
- Independent preview volume and mute controls.
- Automatic preview invalidation after timeline edits.
- Timeline playhead auto-scroll during playback.
- Thumbnails in the media bin and at the start of every video and image clip on the timeline, cached on disk.
- Proxy preview: large or heavy videos get a small, fast copy for smooth editing (toggle in the toolbar). Export and Render Preview always use the original files.
- Persistent cache for thumbnails, waveforms and proxies (limited to 5 GB, oldest files are removed automatically; "Clear cache" button in the toolbar).

### Audio
- Audio waveform visualization in the timeline.
- Audio mixing from dedicated audio tracks and video clips.
- Independent preview volume control.

### Video effects
- Brightness, contrast and saturation.
- Sharpen.
- Grayscale and sepia.
- Vignette.
- Opacity and supported keyframe controls.
- Video fades and transitions.
- Text overlays.

### Project settings and export
- Landscape and portrait project orientations.
- Custom project resolutions.
- Frame-rate settings.
- Render resolution based on project settings.
- MP4, MKV and WebM output.
- Balanced and High rendering quality profiles.
- H.264 hardware encoding through VAAPI when supported.
- Export presets (see below), including audio-only and animated GIF.

## Rendering engines

Veggix Home provides two rendering options.

### MLT — Recommended

MLT is the default renderer for MP4 / H.264 VAAPI exports.

- H.264 hardware encoding through VAAPI.
- AAC audio when the project contains audio.
- CPU-based video filters and multi-track compositing.
- Balanced and High quality encoding profiles.
- Requires MLT (`melt`) and a working VAAPI render device.

MLT does not currently support every Veggix Home editing feature.

If the project contains an unsupported feature, the application stops the MLT export and directs the user to the FFmpeg renderer. This prevents unsupported effects or project behavior from being silently omitted.

### FFmpeg — Alternative

FFmpeg remains available as an alternative rendering engine.

Use FFmpeg when:
- Your project contains features not supported by the MLT renderer.
- You want to export to MKV or WebM.
- MLT or VAAPI is unavailable on your system.

Render Preview continues to use FFmpeg. The **Audio only** and **Animated GIF** presets always use FFmpeg, and so do clip speed, reverse, crop and non-uniform scale.

### Current MLT limitations

- Text shadow is not supported by the current MLT text mapping.
- Text fades and text opacity keyframes need an MLT version whose text filter has an opacity setting (the version in Debian 13 has it; older ones such as MLT 7.4 in Ubuntu 22.04 show the text without fading). Position keyframes work everywhere.
- Text outline is limited to 3 px in the current MLT mapping.
- Some effect strengths may look different between rendering engines.
- Keyframes are rendered by the MLT renderer (the default). The FFmpeg renderer applies keyframes only to text clips (position and opacity); keyframes on video, image and audio clips are ignored there.
- Transitions and other advanced features may require the FFmpeg renderer.

The MLT renderer uses CPU-based filters and compositing. VAAPI hardware encoding is a separate capability; not every video effect is GPU accelerated.

## Export presets

Open **Render / Export** and choose a preset:

| Preset | Output |
|---|---|
| Custom | Project resolution and FPS, MP4 / MKV / WebM |
| YouTube 1080p | MP4, shorter side 1080 px, project aspect kept, high quality |
| Web 720p | Small MP4, shorter side 720 px |
| Vertical | MP4 1080×1920 for TikTok, Reels and Shorts (a landscape project gets black bars; set the project to 1080 × 1920 for a full frame) |
| Square | MP4 1080×1080 |
| Audio only | MP3 192 kbps or WAV; mixes audio clips and the sound of video clips |
| Animated GIF | 480 px on the long edge, 15 FPS, up to 60 seconds, no sound |

## Files and logs

- Error log: `~/.config/veggix-vegas/logs/veggix.log`. Attach it when reporting a problem.
- Cache (thumbnails, waveforms, proxies): `~/.config/veggix-vegas/cache/`, limited to 5 GB; use **Clear cache** in the toolbar to empty it.
- Projects are `.vgx` files (JSON). Older projects are migrated automatically when opened; projects saved by 0.9.0 cannot be opened by older versions.

## Platform

- Debian 13 and compatible Linux distributions.
- 64-bit x86 systems.
- MATE and other Linux desktop environments.

## Installation

Download the latest release:

https://github.com/srdjanbaic/VeggixHome/releases/tag/v0.9.9

### Snap Store

```bash
sudo snap install veggix-home
```

The snap includes FFmpeg and MLT, so nothing else is needed. It is sandboxed: it can read and write files in your home folder (not hidden folders). To use another disk or a USB drive, allow it once with `sudo snap connect veggix-home:removable-media`. Settings, cache and logs of the snap are stored in `~/snap/veggix-home/current/.config/veggix-vegas/`, separate from the `.deb` and AppImage versions.

### Debian package

Install the `.deb` package:

```bash
sudo apt install "./Veggix-Home-0.9.9-amd64.deb"
```

### AppImage

Make the AppImage executable and launch it:

```bash
chmod +x "Veggix-Home-0.9.9-x86_64.AppImage"
./"Veggix-Home-0.9.9-x86_64.AppImage"
```

If AppImage reports a missing FUSE library on Debian, install:

```bash
sudo apt install libfuse2t64
```

## Rendering dependencies

For MLT rendering, install the MLT tools and required multimedia components available for your distribution.

The `melt` executable must be available in the system PATH.

VAAPI hardware encoding requires compatible graphics hardware, drivers and a working render device.

FFmpeg is used by Render Preview and the alternative export renderer.

## Development

### Requirements

- Node.js 22.12.0 or newer.
- npm.
- Git.
- Electron dependencies required by the Linux desktop environment.
- FFmpeg.
- MLT (`melt`) for MLT rendering and related tests.

### Run from source

Clone the repository:

```bash
git clone https://github.com/srdjanbaic/VeggixHome.git
cd VeggixHome
```

Install dependencies:

```bash
npm install
```

Start the application:

```bash
npm start
```

## Build Linux packages

Build both supported Linux package formats:

```bash
npm run dist:linux
```

Build only the Debian package:

```bash
npm run dist:deb
```

Build only the AppImage:

```bash
npm run dist:appimage
```

Build artifacts are written to the `dist/` directory.

## Tests

Unit tests (need Node.js only, and `melt` / `ffmpeg` for a few of them):

```bash
npm test
```

UI and render tests, which start the real application and run real exports (need `ffmpeg`, `melt` and, on a machine without a display, `xvfb`):

```bash
xvfb-run -a npm run test:ui
```

Run the MLT adapter integration test:

```bash
bash scripts/test-mlt-adapter.sh
```

Check JavaScript syntax:

```bash
node --check main.js
node --check preload.js
node --check src/js/app.js
node --check src/engine/mlt-adapter.js
```

## Project structure

- `main.js` — Electron main process and application backend.
- `preload.js` — Secure bridge between the application and Electron.
- `src/index.html` — Application interface.
- `src/css/` — Application styles.
- `src/js/` — User interface and editing logic.
- `src/engine/` — Rendering, encoding and audio processing modules.
- `tests/` — Automated unit tests.
- `docs/` — Documentation and development history.
- `.github/workflows/` — CI and release automation.
- `scripts/` — Development and integration test scripts.
- `build/` — Application build resources and icons.

## Releases

Pushing a tag such as `v0.9.9` (it must match `version` in `package.json`) runs the **Release** workflow on GitHub Actions: it runs all tests, builds the `.deb` and AppImage packages and attaches them, with SHA-256 checksums, to a GitHub Release. The `.deb` depends on `ffmpeg` and `melt`, which `apt` installs automatically. Every push to `main` and every pull request runs the **CI** workflow (unit tests and UI/render tests).

```bash
git tag v0.9.9 && git push origin v0.9.9
```

## Checksums

SHA256 checksums for the 0.9.9 release packages are provided in:

`SHA256SUMS.txt`

Verify downloaded files against these checksums before installation.

## License

MIT — see [LICENSE](LICENSE).
