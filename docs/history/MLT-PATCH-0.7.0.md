# Veggix Home 0.7.0 – MLT adapter patch

This patch replaces `src/engine/mlt-adapter.js` and adds a focused test suite.
It does not modify `main.js`, `preload.js`, `app.js`, the project file format,
autosave, packaging metadata, or the FFmpeg renderer.

## Included

- Resolution parsing for both `1920 x 1080` and Veggix's `1920 × 1080` format.
- Frame-based normalization of existing Veggix project clips.
- MLT XML generation with a profile, producers, per-lane playlists, a tractor,
  video/audio track visibility, and qtext title filters.
- Overlapping clips on one Veggix track are assigned parallel MLT lanes rather
  than being silently discarded.
- Explicit migration warnings for transitions, keyframes, fades and advanced
  image effects that are not yet mapped to MLT.
- One combined test command: `bash scripts/test-mlt-adapter.sh`.

## Important limitations of this stage

This is an isolated XML-generation prototype, not yet the active render engine.
It does not change the FFmpeg render path. Transition behavior, animated
keyframes, detailed effect mappings, exact title placement/typography parity,
audio gain/fades, and VAAPI export integration still require dedicated mapping
and comparison tests before MLT can replace any production workflow.

The MLT smoke test is run only when `melt` is installed. It renders a tiny
synthetic color-and-title timeline to the null consumer; it does not export a
real project or stress the system.
