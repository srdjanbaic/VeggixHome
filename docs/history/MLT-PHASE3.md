# Veggix Home 0.7.0 — MLT integration (Phase 3)

## Status

The MLT adapter is integrated into Electron render IPC as the **default renderer for MP4 / H.264 VAAPI exports**. FFmpeg remains available as an alternative, and the existing FFmpeg pipeline is preserved. Render Preview continues to use FFmpeg.

## MLT renderer limits

- Output: MP4 only.
- Video: H.264 VAAPI through `/dev/dri/renderD128`, `pix_fmt=vaapi`, `qp=28`.
- Audio: AAC at 192 kbit/s when the project contains audio clips.
- Requires `melt` and a usable VAAPI render device.
- Strict mode: if the adapter reports any migration/unsupported-feature warning, MLT export is stopped and the user is directed to FFmpeg. This avoids silently dropping effects or project behavior.
- MKV and WebM remain FFmpeg-only.

## UI

In Render / Export, **MLT · Recommended** is selected by default for MP4 / H.264 VAAPI exports. **FFmpeg · Alternative** remains available. MLT can only be selected with MP4 output.

## Progress and cancellation

MLT progress is read from the `Current Position` frame counter and forwarded through the existing `render:progress` IPC event. The existing Cancel action sends SIGTERM to the active renderer. Temporary MLT XML is stored in a temporary directory and removed when the process exits.

## Validation

Run `bash scripts/test-mlt-adapter.sh`. The script checks JavaScript syntax, UI/IPC wiring, adapter unit tests, generated XML, the absence of Movit/GLSL filters in the multi-track XML, installed MLT services, and a short H.264 VAAPI smoke render when `melt` and `/dev/dri/renderD128` are available.

## Not yet certified

This phase does not make MLT the default and does not certify full-project parity. Real projects containing mixed media, multiple audio tracks, transitions, long titles, and longer timelines still require testing on the target Debian machine. The known long-title overflow issue is not claimed as fixed by this integration.
