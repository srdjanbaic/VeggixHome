'use strict';

// A tiny gap between two clips on the same video track (shorter than about one frame)
// would be rendered as a black frame. This closes such gaps by extending the earlier
// clip up to the start of the next one. Bigger gaps are the user's choice and are kept.

const VISUAL_TYPES = new Set(['video', 'image', 'color']);

function bridgeTinyGaps(clips, fps) {
  const frame = 1 / (Number(fps) > 0 ? Number(fps) : 25);
  const maxGap = frame * 1.5;
  const copies = (Array.isArray(clips) ? clips : []).map(clip => ({ ...clip }));

  const byTrack = new Map();
  for (const clip of copies) {
    if (!VISUAL_TYPES.has(clip.type)) continue;
    if (!byTrack.has(clip.trackId)) byTrack.set(clip.trackId, []);
    byTrack.get(clip.trackId).push(clip);
  }

  for (const track of byTrack.values()) {
    track.sort((a, b) => Number(a.start) - Number(b.start));
    for (let i = 0; i < track.length - 1; i++) {
      const current = track[i];
      const next = track[i + 1];
      const end = Number(current.start) + Number(current.duration);
      const gap = Number(next.start) - end;
      // reverse clips start from the end of their source range, so they are not stretched
      if (gap > 0.000001 && gap < maxGap && !current.reverse) {
        current.duration = Number(next.start) - Number(current.start);
      }
    }
  }
  return copies;
}

// Puts the start and the end of every visual clip on the frame grid. A clip that starts between two
// frames (for example after a split at 3.37 s) gets fractional timestamps in the FFmpeg filter graph,
// and its last frame can then be lost, which shows as one black frame at the cut. Start and end are
// rounded the same way, so clips that touch each other still touch after rounding.
function snapToFrames(clips, fps) {
  const rate = Number(fps) > 0 ? Number(fps) : 25;
  return (Array.isArray(clips) ? clips : []).map(clip => {
    if (!VISUAL_TYPES.has(clip.type)) return { ...clip };
    const start = Math.max(0, Number(clip.start) || 0);
    const end = start + Math.max(0, Number(clip.duration) || 0);
    const startFrame = Math.round(start * rate - 1e-6);
    const endFrame = Math.max(startFrame + 1, Math.round(end * rate - 1e-6));
    return { ...clip, start: startFrame / rate, duration: (endFrame - startFrame) / rate };
  });
}

module.exports = { bridgeTinyGaps, snapToFrames };
