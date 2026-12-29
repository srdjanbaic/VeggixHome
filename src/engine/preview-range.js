'use strict';

// Render Preview for a part of the timeline: cuts every clip to [rangeStart, rangeEnd]
// and moves the result so that the range starts at 0. The clips are cut the same way
// as the Split command in the editor (sourceIn, reverse, keyframes), so the preview
// of a range looks exactly like the same part of the full project.

function clipSpeed(clip) {
  const s = Number(clip && clip.speed);
  return Number.isFinite(s) && s > 0 ? Math.min(4, Math.max(0.25, s)) : 1;
}

function interpolateKeyframes(frames, time) {
  if (!frames.length) return 0;
  if (time <= frames[0].time) return frames[0].value;
  const last = frames[frames.length - 1];
  if (time >= last.time) return last.value;
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (time >= a.time && time <= b.time) {
      const progress = (time - a.time) / Math.max(0.000001, b.time - a.time);
      return a.value + (b.value - a.value) * progress;
    }
  }
  return last.value;
}

function cutKeyframes(keyframes, from, to) {
  const source = Array.isArray(keyframes) ? keyframes : [];
  const byProperty = new Map();
  for (const k of source) {
    const time = Number(k.time);
    const value = Number(k.value);
    if (!k || !k.property || !Number.isFinite(time) || !Number.isFinite(value)) continue;
    if (!byProperty.has(k.property)) byProperty.set(k.property, []);
    byProperty.get(k.property).push({ ...k, time, value });
  }

  const result = [];
  for (const [property, frames] of byProperty) {
    frames.sort((a, b) => a.time - b.time);
    const kept = frames.filter(k => k.time > from + 0.001 && k.time < to - 0.001);
    const edge = time => ({ property, time: Math.max(0, time - from), value: interpolateKeyframes(frames, time) });
    result.push(edge(from), ...kept.map(k => ({ ...k, time: k.time - from })), edge(to));
  }
  return result;
}

function trimClipsToRange(clips, rangeStart, rangeEnd) {
  const start = Number(rangeStart);
  const end = Number(rangeEnd);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < 0.001) {
    throw new Error('Invalid preview range.');
  }

  const result = [];
  for (const clip of Array.isArray(clips) ? clips : []) {
    const clipStart = Number(clip.start) || 0;
    const clipDuration = Number(clip.duration) || 0;
    const from = Math.max(clipStart, start);
    const to = Math.min(clipStart + clipDuration, end);
    if (to - from < 0.001) continue;

    const t0 = from - clipStart;
    const t1 = to - clipStart;
    const copy = JSON.parse(JSON.stringify(clip));
    const speed = clipSpeed(clip);
    const sourceIn = Number(clip.sourceIn) || 0;

    copy.start = from - start;
    copy.duration = to - from;
    copy.sourceIn = clip.reverse ? sourceIn + (clipDuration - t1) * speed : sourceIn + t0 * speed;

    if (Array.isArray(clip.keyframes) && clip.keyframes.length) {
      copy.keyframes = cutKeyframes(clip.keyframes, t0, t1);
    }

    // Fades and transitions belong to the original edges of the clip only.
    if (t0 > 0.001) {
      copy.fadeIn = 0;
      copy.audioFadeIn = 0;
      copy.transition = 'none';
    }
    if (t1 < clipDuration - 0.001) {
      copy.fadeOut = 0;
      copy.audioFadeOut = 0;
    }

    result.push(copy);
  }
  return result;
}

module.exports = { trimClipsToRange, clipSpeed };
