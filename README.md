# Veggix Home 0.7.0

**Performance & Stability Edition**

Veggix Home is a multi-track desktop video editor built with Electron, JavaScript, MLT and FFmpeg.

Designed for Linux, it provides a timeline-based editing workflow for video, audio, images, colors and text.

## Features

### Timeline and editing
- Multi-track video, audio, image, color and text layers.
- Clip selection, positioning, trimming, splitting and duplication.
- Track ordering and track management.
- Undo and redo.
- Timeline markers.
- Project save and open.
- Autosave and session recovery.

### Preview and playback
- Timeline-based preview playback.
- Multiple simultaneous video layers.
- Synchronized timeline playback.
- Render Preview.
- Independent preview volume and mute controls.
- Automatic preview invalidation after timeline edits.
- Timeline playhead auto-scroll during playback.

### Video effects
- Brightness, contrast and saturation.
- Blur and sharpen.
- Grayscale and sepia.
- Vignette.
- Glow through the FFmpeg rendering pipeline.
- Opacity and supported keyframe controls.
- Video fades and transitions.
- Text overlays.

### Project settings and export
- Landscape and portrait project orientations.
- Custom project resolutions.
- Frame-rate settings.
- Render resolution based on project settings.
- MP4, MKV and WebM output.
- Audio mixing from dedicated audio tracks and video clips.
- H.264 hardware encoding through VAAPI when supported.

## Rendering engines

Veggix Home 0.7.0 provides two rendering options.

### MLT — Recommended

MLT is the default renderer for MP4 / H.264 VAAPI exports.

- H.264 hardware encoding through VAAPI.
- AAC audio when the project contains audio.
- CPU-based video filters and multi-track compositing.
- Requires MLT (`melt`) and a working VAAPI render device.

MLT does not currently support every Veggix Home effect or editing feature.

If the project contains an unsupported feature, the application stops the MLT export and directs the user to the FFmpeg renderer. This prevents unsupported effects or project behavior from being silently omitted.

### FFmpeg — Alternative

FFmpeg remains available as an alternative rendering engine.

Use FFmpeg when:
- Your project contains effects not supported by the MLT renderer.
- You need Glow.
- You want to export to MKV or WebM.
- MLT or VAAPI is unavailable on your system.

Render Preview continues to use FFmpeg.

### Current MLT limitations

- Glow is not yet implemented in the MLT renderer.
- Text shadow is not supported by the current MLT text mapping.
- Text outline is limited to 3 px in the current MLT mapping.
- Some effect strengths may look different between rendering engines.
- Transitions, animated keyframes and other advanced features may require the FFmpeg renderer.

The MLT renderer uses CPU-based filters and compositing. VAAPI hardware encoding is a separate capability; not every video effect is GPU accelerated.

## Platform

- Debian 13 and compatible Linux distributions.
- x86_64 (AMD64).
- Node.js 22+ and npm (development only).
- FFmpeg and FFprobe.
- MLT (`melt`) for MLT rendering.
- A compatible VAAPI device and driver for hardware encoding.

## Installation

Download the latest 0.7.0 packages from:

**[Veggix Home 0.7.0 — GitHub Release](https://github.com/srdjanbaic/VeggixHome/releases/tag/v0.7.0)**

### Debian package

Download `Veggix Home-0.7.0-amd64.deb` and install it:

    sudo apt install ./Veggix\ Home-0.7.0-amd64.deb

### AppImage

Download `Veggix Home-0.7.0-x86_64.AppImage`, then run:

    chmod +x "Veggix Home-0.7.0-x86_64.AppImage"
    ./"Veggix Home-0.7.0-x86_64.AppImage"

On Debian, AppImage may require FUSE compatibility:

    sudo apt install libfuse2t64

### Rendering dependencies

For MLT rendering, install FFmpeg and MLT:

    sudo apt install ffmpeg melt

MLT hardware encoding additionally requires a compatible VAAPI device and working driver.

## Verify downloaded files

The GitHub release includes `SHA256SUMS-0.7.0.txt`.

This file contains SHA-256 checksums for the Debian package and AppImage. It allows you to verify that downloaded files match the original release files.

Place the two downloaded packages and the checksum file in the same directory, then run:

    sha256sum -c SHA256SUMS-0.7.0.txt

Both package checks should report `OK` if the files match.

## Development

Clone the repository:

    git clone https://github.com/srdjanbaic/VeggixHome.git
    cd VeggixHome

Install system dependencies:

    sudo apt install ffmpeg melt

Install Node.js dependencies:

    npm install

Start the application:

    npm start

## Build Linux packages

Build both Debian and AppImage packages:

    npm run dist:linux

Or build separately:

    npm run dist:deb
    npm run dist:appimage

Packages are generated in the `dist` directory.

## Tests

Run the MLT adapter verification suite:

    bash scripts/test-mlt-adapter.sh

The test suite checks JavaScript syntax, adapter behavior, generated MLT XML, filter availability and, when the required hardware and software are available, a short VAAPI rendering test.

## Project files

Project files reference media using file paths. Keep the original video, audio and image files accessible when reopening projects.

## License

MIT
