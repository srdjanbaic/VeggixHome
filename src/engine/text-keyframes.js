'use strict';

// Keyframe-ovi za tekstualne klipove: positionX, positionY (% okvira, 50 = centar) i opacity (0-1).
// Vrednosti između keyframe-ova su linearne, isto kao u pregledu i u MLT rendereru.
// Ovaj modul pravi FFmpeg izraz u vremenu t (sekunde celog projekta) za drawtext filter.

const TEXT_KEYFRAME_PROPERTIES = ['positionX', 'positionY', 'opacity'];

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampNum(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function fmt(value) {
  return String(Math.round(value * 10000) / 10000);
}

function framesFor(clip, property) {
  const source = Array.isArray(clip && clip.keyframes) ? clip.keyframes : [];
  const frames = source
    .filter(k => k && k.property === property &&
      Number.isFinite(Number(k.time)) && Number.isFinite(Number(k.value)))
    .map(k => ({ time: Math.max(0, Number(k.time)), value: Number(k.value) }))
    .sort((a, b) => a.time - b.time);
  // Dva keyframe-a na istom vremenu: važi poslednji.
  const out = [];
  for (const f of frames) {
    if (out.length && Math.abs(out[out.length - 1].time - f.time) < 1e-6) out[out.length - 1] = f;
    else out.push(f);
  }
  return out;
}

function hasTextKeyframes(clip, property) {
  return framesFor(clip, property).length > 0;
}

// Vrednost keyframe-a u trenutku clipTime (sekunde od početka klipa).
function textKeyframeValue(clip, property, clipTime, fallback, min, max) {
  const frames = framesFor(clip, property);
  const clampValue = v => clampNum(v, min, max);
  if (!frames.length) return clampValue(num(fallback, 0));
  if (clipTime <= frames[0].time) return clampValue(frames[0].value);
  const last = frames[frames.length - 1];
  if (clipTime >= last.time) return clampValue(last.value);
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (clipTime >= a.time && clipTime <= b.time) {
      const ratio = (clipTime - a.time) / Math.max(1e-6, b.time - a.time);
      return clampValue(a.value + (b.value - a.value) * ratio);
    }
  }
  return clampValue(num(fallback, 0));
}

// FFmpeg izraz u t (apsolutno vreme projekta). Zarezi NISU escape-ovani.
function textKeyframeExpression(clip, property, fallback, min, max) {
  const start = num(clip.start, 0);
  const frames = framesFor(clip, property)
    .map(f => ({ t: start + f.time, v: clampNum(f.value, min, max) }));
  if (!frames.length) return fmt(clampNum(num(fallback, 0), min, max));
  if (frames.length === 1) return fmt(frames[0].v);
  let expr = fmt(frames[frames.length - 1].v);
  for (let i = frames.length - 2; i >= 0; i--) {
    const a = frames[i];
    const b = frames[i + 1];
    const segment = `${fmt(a.v)}+(${fmt(b.v - a.v)})*(t-${fmt(a.t)})/${fmt(b.t - a.t)}`;
    expr = `if(lt(t,${fmt(b.t)}),${segment},${expr})`;
  }
  return `if(lt(t,${fmt(frames[0].t)}),${fmt(frames[0].v)},${expr})`;
}

module.exports = {
  TEXT_KEYFRAME_PROPERTIES,
  hasTextKeyframes,
  textKeyframeValue,
  textKeyframeExpression
};
