# Veggix Home 0.9.0

**Quality & Editing Improvements Edition**

Veggix Home is a multi-track desktop video editor built with Electron, JavaScript, MLT and FFmpeg.

Designed for Linux, it provides a timeline-based editing workflow for video, audio, images, colors and text.

## Features

### Timeline and editing
- Multi-track video, audio, image, color and text layers.
- Clip selection, positioning, trimming, splitting and duplication.
- Multi-selection: Ctrl+click or drag a box on empty track space; move, delete, ripple delete, split and duplicate several clips at once.
- Transform in the Inspector: position, scale (5–400%), rotation, horizontal/vertical flip and crop. Position and scale can also be animated with keyframes. Crop and different X/Y scale need the FFmpeg renderer; MLT reports them as unsupported. Clips with a transform have no black letterbox bars, so the track below shows through (picture-in-picture).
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
- Render Preview.
- Independent preview volume and mute controls.
- Automatic preview invalidation after timeline edits.
- Timeline playhead auto-scroll during playback.
- Thumbnails in the media bin, cached on disk.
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

## Rendering engines

Veggix Home 0.9.0 provides two rendering options.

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

Render Preview continues to use FFmpeg.

### Current MLT limitations

- Text shadow is not supported by the current MLT text mapping.
- Text outline is limited to 3 px in the current MLT mapping.
- Some effect strengths may look different between rendering engines.
- Transitions, animated keyframes and other advanced features may require the FFmpeg renderer.

The MLT renderer uses CPU-based filters and compositing. VAAPI hardware encoding is a separate capability; not every video effect is GPU accelerated.

## Platform

- Debian 13 and compatible Linux distributions.
- 64-bit x86 systems.
- MATE and other Linux desktop environments.

## Installation

Download the latest release:

https://github.com/srdjanbaic/VeggixHome/releases/tag/v0.9.0

### Debian package

Install the `.deb` package:

```bash
sudo apt install "./Veggix-Home-0.9.0-amd64.deb"
```

### AppImage

Make the AppImage executable and launch it:

```bash
chmod +x "Veggix-Home-0.9.0-x86_64.AppImage"
./"Veggix-Home-0.9.0-x86_64.AppImage"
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

Run the automated tests:

```bash
node tests/mlt-encoding.test.js
node tests/frame-navigation.test.js
node tests/audio-waveform.test.js
node tests/mlt-adapter.test.js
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
- `tests/` — Automated tests.
- `scripts/` — Development and integration test scripts.
- `build/` — Application build resources and icons.

## Checksums

SHA256 checksums for the 0.9.0 release packages are provided in:

`SHA256SUMS.txt`

Verify downloaded files against these checksums before installation.

## License

ISC

## Releases

Pushing a tag such as `v0.9.0` (it must match `version` in `package.json`) runs the **Release** workflow on GitHub Actions: it runs all tests, builds the `.deb` and AppImage packages and attaches them, with SHA-256 checksums, to a GitHub Release. The `.deb` depends on `ffmpeg` and `melt`, which `apt` installs automatically. Every push to `main` and every pull request runs the **CI** workflow (unit tests and UI/render tests).

```bash
git tag v0.9.0 && git push origin v0.9.0
```
