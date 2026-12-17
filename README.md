# Veggix Home 0.6.0

Veggix Home is a multi-track desktop video editor built with Electron, JavaScript and FFmpeg.

Designed for Linux, it provides a timeline-based editing workflow for video, audio, images, colors and text.

## Platform

- Debian 13 and compatible Linux distributions
- x86_64 (AMD64)
- Node.js 22+ and npm (development only)
- FFmpeg and FFprobe

## Development

Install dependencies:

    sudo apt install ffmpeg
    npm install

Start the application:

    npm start

## Build Linux packages

Build both Debian and AppImage packages:

    npm run dist:linux

Or build separately:

    npm run dist:deb
    npm run dist:appimage

Packages are generated in the dist directory.

## Installation

Debian package:

    sudo apt install ./dist/'Veggix Home-0.6.0-amd64.deb'

AppImage:

    chmod +x ./dist/'Veggix Home-0.6.0-x86_64.AppImage'
    ./dist/'Veggix Home-0.6.0-x86_64.AppImage'

On Debian, AppImage may require FUSE compatibility:

    sudo apt install libfuse2t64

## Version 0.6.0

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
- Render Preview for generating a playback preview.
- Automatic preview invalidation after timeline edits.

### Video effects
- Brightness, contrast and saturation.
- Blur, grayscale and sepia.
- Sharpen and glow.
- Opacity and keyframe controls.
- Video fades and transitions.

### Project settings and export
- Landscape and portrait project orientations.
- Custom project resolutions.
- Frame-rate settings.
- Render resolution based on project settings.
- FFmpeg-based export.
- MP4, MKV and WebM formats.
- Audio mixing from dedicated audio tracks and video clips.
- Text overlays in exported video.

## Notes and limitations

Veggix Home is an actively developed desktop video editor.

Preview playback and final rendering may differ in some compositing and effects situations. Rendering performance depends on the host system and FFmpeg.

Project files reference media using file paths. Keep the original media files accessible when reopening projects.

## License

MIT
