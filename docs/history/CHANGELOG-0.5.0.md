# Veggix Vegas 0.5.0 — changes in this build

- Updated app version labels to 0.5.0.
- Added Inspector controls for clip timing, source in-point, track, video image effects, transitions and audio fades/volume.
- Connected brightness, contrast, saturation, blur, grayscale and sepia settings to the FFmpeg export filter graph.
- Connected video alpha fades/dissolves and audio fade-in/fade-out to export.
- Reworked preview seeking so media source changes are handled after metadata loads and the playhead seeks within the active clip.
- Changed playback to stop at the end of the final timeline clip; removed the artificial 30-second minimum duration.
- Kept VIDEO 1 composited above VIDEO 2.

## Checks performed

- `node --check` passed for `main.js`, `preload.js` and `src/js/app.js`.
- FFmpeg smoke render passed with combined video effects, alpha fades and audio fades.
- Layer-order render passed: VIDEO 1 red is visible above VIDEO 2 blue.
- Electron launched and remained running under Xvfb with `--no-sandbox`.

## Known limitations

- A true multi-clip NLE transition editor is not implemented; dissolve/crossfade-style transitions use alpha fades, and crossfade-style blends require timeline overlap.
- Preview is a single active-video monitor and does not reproduce every export effect exactly in real time.
- Audio embedded inside video files is not mixed; use dedicated audio tracks.
- Linux installer generation could not be completed in this environment because electron-builder needed a GitHub download and DNS/network access was unavailable. Run `npm run dist:linux` on Debian with network access to create `.deb` and AppImage packages.
