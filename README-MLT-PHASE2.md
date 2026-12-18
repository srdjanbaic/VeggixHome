# Veggix Home 0.7.0 – MLT adapter phase 2.2

This patch corrects the MLT image-format path for the current multi-track XML
renderer. It changes only the isolated adapter, its tests, and the combined
verification script. It does **not** connect MLT to Electron or replace the
production FFmpeg renderer.

## Why Movit/GLSL was removed from this MLT path

The previous adapter emitted `movit.*` filters inside a multi-track XML
`tractor` composition. Movit filters produce GLSL/OpenGL textures. MLT's
current multi-track `tractor`/CPU compositing path can then ask
`avcolor_space` to convert a GLSL image as though it were a normal pixel
format, producing:

`[filter avcolor_space] Invalid format glsl`

This is a known MLT limitation discussed by the MLT maintainers. The current
adapter therefore keeps the complete XML composition on ordinary CPU image
formats and does not mix Movit/GLSL frames into the `tractor` output.

## Updated filter mapping

- Brightness, contrast, saturation and grayscale: `avfilter.eq`
- Blur: `avfilter.gblur`
- Sharpen: `avfilter.unsharp`
- Vignette: `avfilter.vignette`
- Position, scale, clip opacity and video fades: MLT `affine` using the
  animated `transition.rect` property, including its opacity component
- Text and text fades: MLT `qtext`
- Audio gain and fades: MLT `volume`
- Sepia: MLT `sepia`
- Cross-track compositing: MLT `qtblend`

## Explicit limitations

- **Glow is deliberately not approximated by blur.** The adapter emits a
  migration warning and leaves Glow to the existing FFmpeg renderer. This
  avoids silently changing the visual effect.
- Text shadow remains unsupported by the qtext mapping in this phase.
- qtext outline remains capped at 3 px.
- Vignette and sharpen strengths are approximate and need visual comparison.
- The adapter remains isolated: no production render switching, preview IPC,
  or Electron UI integration is included.
- This CPU-filter MLT path avoids the GLSL format conflict; it does not claim
  that all video effects are GPU accelerated. VAAPI hardware encoding is a
  separate capability and must be validated by the MLT render smoke test on
  the target Debian system.

## Verification

Run from the project root:

```bash
bash scripts/test-mlt-adapter.sh
```

The script checks JavaScript syntax, adapter tests, XML structure, absence of
Movit/GLSL services, and local MLT filter availability. If `melt` and the
VAAPI render node are available, it also attempts a short H.264 VAAPI render
and verifies the resulting stream with `ffprobe`.

A successful JavaScript/XML test is not, by itself, proof that the local MLT
renderer or VAAPI output works. The final smoke render must pass on the target
Debian installation before the adapter is considered ready for integration.
