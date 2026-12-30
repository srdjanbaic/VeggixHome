# Changelog

All notable changes to Veggix Home. Older notes (0.5.0 and the MLT development notes) are in [`docs/history/`](docs/history/).

## 0.9.9

- Picture in picture and other overlays: the clip on the upper track no longer turns black for a moment (or for several seconds with big files) when it starts.
  - Before, the preview built the video layers from scratch when the overlap began, so every layer was black until its file was opened and decoded.
  - Now clips that will overlap within the next 5 seconds are loaded and positioned in advance. A layer stays hidden until it really has its frame, and the picture that was on the screen stays visible meanwhile, so there is never a black rectangle.
  - Measured in the app with two 1080p clips: 5 completely black preview samples at the start of the overlay before, 0 now.

## 0.9.8

- Clips now join exactly at any zoom level. The end of one clip meets the start of the next one frame-exactly, so there is no accidental overlap (which looked like a transition) and no gap.
  - The edges of other clips and the playhead are caught within about 5 px, but never less than half a frame, so the magnet still works when the timeline is zoomed in a lot.
  - Edges always win over the time grid.
- When the timeline is zoomed in far enough (4 px per frame or more), clips and trims are placed on whole frames. This does not lock, so you can still move frame by frame. Hold Shift to move without any snapping.

## 0.9.7

- Zooming the timeline (Zoom + / Zoom -) keeps the playhead at the same place on the screen, so the view stays focused on it. If the playhead was out of view, it is brought to the middle.
- Gentler magnetic snapping of clips: clips catch the playhead and the edges of other clips within about 5 px (at most 0.12 s) and let go after about 8 px, instead of 8 / 17 px. The time grid only snaps when you are zoomed in (150 px per second or more), so clips no longer jump by whole steps at low zoom. Hold Shift to move without snapping.

## 0.9.6

- Black frame at the cut between clips, found and fixed in the export and in Render Preview: a clip that starts between two frames (for example after a split at 3.37 s) lost its last frame in the FFmpeg export. The start and end of every video, image and colour clip are now put on the frame grid, so touching clips stay touching. Tiny gaps are now also closed in the MLT export.
- Split now cuts only the selected clip. Before, other clips under the playhead could be cut too. If no clip is selected, Split asks you to select one.
- Moving, trimming or splitting a clip no longer scrolls the timeline back to the playhead. The view follows the playhead only when the playhead moves (playback, clicking the ruler, Previous / Next edit).
- Sharper thumbnails in the media bin and on the clips (generated at 240 px height instead of 90 px; old small thumbnails are regenerated automatically).
- Tests extended in `tests/timeline-gaps.test.js`.

## 0.9.5

- Every video and image clip on the timeline now shows a thumbnail of its first frame at its beginning. After trimming or splitting, the thumbnail shows the frame where the clip really starts (also for reversed clips).
- No more black frames between clips:
  - In the preview, the last frame stays on the screen while the next clip is loading, instead of a black flash at the cut.
  - Tiny gaps between clips (shorter than about one frame) are closed when rendering and in the Render Preview. Before, they were exported as a black frame. Bigger gaps are kept, because they can be intentional.
  - Clips now attract the edges of their neighbours within at least two frames (before only 8 pixels, which was less than a frame at high zoom), so that moving or trimming clips does not leave a tiny gap by accident.
  - Floating point error can no longer open a one-sample gap between two touching clips in the preview.
- New test `tests/timeline-gaps.test.js`.

## 0.9.4

- Render Preview can render only a selected part of the timeline, like the loop region in Vegas Pro: drag on the time ruler while holding Shift, or press `I` and `O` at the playhead to set the start and the end. The range is shown on the timeline and next to the Render Preview button; double-click the ruler or click the label to clear it, and then Render Preview renders the whole project again. The clips are cut the same way as with Split (speed, reverse, keyframes, fades), so the range looks like the same part of the full project.
- When you click or drag on the ruler to go back (or forward) while the project is playing, the video now jumps to the new position together with the audio. Before, only the audio moved and the video kept running from the old position.
- Closing the window (X button, Alt+F4, Ctrl+Q) now asks whether to save the project if it has unsaved changes (Save, Don't Save, Cancel).
- Rendered preview: Stop now stops the preview (before, it kept playing and restarted from the beginning on the next key press), and other keys can no longer start it by accident. At the end the preview stays loaded instead of being discarded, so Play simply starts it again.
- New test `tests/preview-range.test.js`.
- Local snap build for testing (`snap/snapcraft.yaml`, `scripts/build-snap.sh`, `docs/SNAP.md`); `npm run dist:dir` builds the unpacked app. Version 0.9.3 is published on the Snap Store (`sudo snap install veggix-home`).
- Snap fixes found while testing the snap: ffmpeg needs `libblas`/`liblapack`, MLT text needs the Qt plugin path (offscreen platform), and the snap has a `contact` link.

## 0.9.3

- Text clips can now be animated with keyframes: Position X, Position Y and Opacity (Keyframe Animation section in the Inspector, same Add / Update, Remove, Previous and Next buttons as for video). They work in the preview, in the MLT renderer and in the FFmpeg renderer.
- Ctrl+D now duplicates the selected clip while the cursor is in a text field of the Inspector (before, the shortcut was ignored there).
- README: text fades and text opacity keyframes need a recent MLT (older versions ignore them); the new text test skips that check on such MLT versions.
- README: keyframes are rendered by the MLT renderer; the FFmpeg renderer applies them only to text clips.

## 0.9.2

- Undo and redo now refresh the video preview right away (before, the picture kept showing the undone effect until the next seek).

## 0.9.1

- Two video tutorials are linked from the README.
- All messages in the interface are now in English: the notes under the export presets and the warnings of the MLT renderer were partly in Serbian.
- Fixed the version shown in the footer of the window (it still said 0.6.0). A test now checks that the version in the window matches `package.json` and `CHANGELOG.md`.

## 0.9.0

### Editing
- **Multi-selection** (Ctrl+click or a box drag on empty track space), with move, delete, ripple delete, split and duplicate for several clips at once. **Copy, cut and paste** of clips (Ctrl+C / Ctrl+X / Ctrl+V) at the playhead, and Ctrl+A.
- **Clip speed** 0.25×–4× (audio keeps its pitch) and **reverse** (up to 10 s per video clip).
- **Transform** in the Inspector: position, scale, rotation, horizontal/vertical flip and crop. Crop and different X/Y scale need the FFmpeg renderer.

### Export
- **Export presets** in the Render dialog: YouTube 1080p, Web 720p, Vertical 1080×1920, Square 1080×1080, Audio only (MP3 / WAV) and Animated GIF (480 px, 15 FPS, up to 60 s). Text sizes scale with the output size.
- FFmpeg export writes the clip summary and filter graph to the log, which makes problems easier to diagnose.

### Performance
- Persistent **cache** for thumbnails, waveforms and preview proxies (up to 5 GB, pruned automatically, "Clear cache" button).
- **Proxy preview** for large or heavy videos (toggle in the toolbar). Export always uses the original files.

### Reliability
- Error log at `~/.config/veggix-vegas/logs/veggix.log`.
- Safer project open/save with a versioned project format (`.vgx`, version 7) and automatic migration of older projects. Projects saved by 0.9.0 cannot be opened by older versions, which refuse newer formats instead of damaging them.

### Packaging and development
- **GitHub Actions**: tests on every push and pull request; a tag such as `v0.9.0` builds the `.deb` and AppImage and publishes them with SHA-256 checksums.
- The `.deb` now depends on `ffmpeg` and `melt`, so `apt` installs them automatically.
- Release files are named `Veggix-Home-<version>-<arch>.<ext>` (no spaces).
- Documentation reorganised: old development notes moved to `docs/history/`.

## 0.8.0
Quality & editing improvements: MLT renderer as the default export engine, audio waveforms, frame-by-frame navigation, render quality profiles and VAAPI hardware encoding.

## 0.7.0
Performance & stability: MLT adapter improvements and test suite.

## 0.6.0
Early MLT renderer integration and MIT license.

## 0.5.0
See [`docs/history/CHANGELOG-0.5.0.md`](docs/history/CHANGELOG-0.5.0.md).
