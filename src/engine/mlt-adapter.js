'use strict';

/**
 * Veggix Home -> MLT adapter (phase 2).
 *
 * This module is deliberately isolated from the production renderer. It
 * normalizes the existing Veggix project model and emits an MLT XML timeline.
 * Unsupported or approximate mappings are reported in `warnings`.
 */

const { transformOf, hasCrop } = require('./clip-transform');

function number(value, fallback = 0) {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, number(value, min)));
}

function fmt(value) {
  const n = number(value);
  return String(Number(n.toFixed(6)));
}

function resolutionSize(resolution) {
  if (resolution && typeof resolution === 'object') {
    return {
      width: Math.round(number(resolution.width, 1920)),
      height: Math.round(number(resolution.height, 1080))
    };
  }

  const match = String(resolution || '').match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/i);
  return match
    ? { width: Number(match[1]), height: Number(match[2]) }
    : { width: 1920, height: 1080 };
}

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colorResource(clip) {
  const raw = String(clip.color || 'black').trim();
  if (/^#[0-9a-f]{6}$/i.test(raw)) return `0x${raw.slice(1)}`;
  if (/^[a-z]+$/i.test(raw)) return raw;
  return 'black';
}

function normalizeKeyframes(clip, fps) {
  const duration = Math.max(0, number(clip.duration));
  const source = Array.isArray(clip.keyframes) ? clip.keyframes : [];
  return source
    .filter(k => k && typeof k.property === 'string' &&
      Number.isFinite(Number(k.time)) && Number.isFinite(Number(k.value)))
    .map(k => ({
      property: k.property,
      time: clamp(k.time, 0, duration),
      frame: clamp(Math.round(clamp(k.time, 0, duration) * fps), 0,
        Math.max(0, Math.round(duration * fps) - 1)),
      value: number(k.value)
    }))
    .sort((a, b) => a.frame - b.frame);
}

function keyframeValueAt(clip, propertyName, seconds, fallback) {
  const base = number(fallback);
  const frames = (Array.isArray(clip.keyframes) ? clip.keyframes : [])
    .filter(k => k && k.property === propertyName &&
      Number.isFinite(Number(k.time)) && Number.isFinite(Number(k.value)))
    .sort((a, b) => Number(a.time) - Number(b.time));

  if (!frames.length) return base;
  const t = Math.max(0, number(seconds));
  if (t <= Number(frames[0].time)) return number(frames[0].value, base);
  if (t >= Number(frames[frames.length - 1].time)) {
    return number(frames[frames.length - 1].value, base);
  }

  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    const ta = number(a.time);
    const tb = number(b.time);
    if (t >= ta && t <= tb) {
      const ratio = (t - ta) / Math.max(0.000001, tb - ta);
      return number(a.value) + (number(b.value) - number(a.value)) * ratio;
    }
  }
  return base;
}

function normalizeProject(project = {}) {
  const fps = number(project.fps, 25);
  if (fps <= 0 || fps > 240) throw new Error(`Invalid FPS value: ${fps}`);

  const resolution = resolutionSize(project.resolution);
  if (resolution.width <= 0 || resolution.height <= 0 ||
      resolution.width > 16384 || resolution.height > 16384) {
    throw new Error('Invalid project resolution.');
  }

  const sourceTracks = Array.isArray(project.tracks) ? project.tracks : [];
  const sourceClips = Array.isArray(project.clips) ? project.clips : [];
  const tracks = sourceTracks.map((track, index) => ({
    id: track.id ?? index,
    name: String(track.name || `TRACK ${track.id ?? index}`),
    type: String(track.type || 'video').toLowerCase(),
    clips: [],
    lanes: []
  }));
  const trackMap = new Map(tracks.map(track => [String(track.id), track]));
  const warnings = [];
  const normalizedClips = [];

  for (const [index, clip] of sourceClips.entries()) {
    const start = number(clip.start);
    const duration = number(clip.duration);
    const sourceIn = number(clip.sourceIn);
    const id = clip.id ?? `clip-${index}`;

    if (duration <= 0) {
      warnings.push(`Clip ${id}: skipped because its duration is 0.`);
      continue;
    }
    if (start < 0 || sourceIn < 0) {
      throw new Error(`Clip ${id}: negative position or sourceIn.`);
    }

    if (clip.type === 'video' || clip.type === 'image') {
      const tf = transformOf(clip);
      if (hasCrop(tf)) {
        warnings.push(`Clip ${id}: crop is not supported by the MLT renderer yet; use the FFmpeg renderer.`);
      }
      if (Math.abs(tf.scaleX - tf.scaleY) > 1e-3) {
        warnings.push(`Clip ${id}: different X and Y scale is not supported by the MLT renderer (it keeps the aspect ratio); use the FFmpeg renderer or equal values.`);
      }
    }

    if ((clip.type === 'video' || clip.type === 'audio') &&
        (Math.abs(number(clip.speed, 1) - 1) > 1e-6 || clip.reverse)) {
      warnings.push(`Clip ${id}: speed change and reverse are not supported by the MLT renderer yet; use the FFmpeg renderer.`);
    }

    const trackId = clip.trackId ?? 0;
    let track = trackMap.get(String(trackId));
    if (!track) {
      const inferredType = clip.type === 'audio' ? 'audio' :
        clip.type === 'text' ? 'text' : 'video';
      track = {
        id: trackId,
        name: `TRACK ${trackId}`,
        type: inferredType,
        clips: [],
        lanes: []
      };
      tracks.push(track);
      trackMap.set(String(trackId), track);
      warnings.push(`Clip ${id}: track ${trackId} was missing; it was added to the plan.`);
    }

    const type = String(clip.type || track.type || 'video').toLowerCase();
    const kind = type === 'text' || track.type === 'text' ? 'text' :
      type === 'audio' || track.type === 'audio' ? 'audio' : 'video';
    if (kind !== 'text' && type !== 'color' && !clip.mediaPath) {
      throw new Error(`Clip ${id}: mediaPath is missing.`);
    }

    const startFrame = Math.round(start * fps);
    const durationFrames = Math.max(1, Math.round(duration * fps));
    const item = {
      id,
      fps,
      name: String(clip.name || `Clip ${id}`),
      type,
      kind,
      trackId,
      start,
      duration,
      sourceIn,
      startFrame,
      durationFrames,
      sourceInFrame: Math.round(sourceIn * fps),
      endFrame: startFrame + durationFrames,
      mediaPath: clip.mediaPath || null,
      color: clip.color || null,
      properties: { ...clip },
      transitionInFrames: 0,
      transitionOutFrames: 0
    };
    item.keyframes = normalizeKeyframes(clip, fps);
    track.clips.push(item);
    normalizedClips.push(item);
  }

  // Split overlapping clips on a single Veggix track into parallel MLT lanes.
  for (const track of tracks) {
    track.clips.sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);
    for (const clip of track.clips) {
      let lane = track.lanes.find(candidate => candidate.endFrame <= clip.startFrame);
      if (!lane) {
        lane = { index: track.lanes.length, endFrame: 0, clips: [] };
        track.lanes.push(lane);
      }
      lane.clips.push(clip);
      lane.endFrame = clip.endFrame;
    }

    // Veggix transitions are stored on the incoming clip, as in main.js.
    for (let i = 1; i < track.clips.length; i++) {
      const previous = track.clips[i - 1];
      const current = track.clips[i];
      const transition = String(current.properties.transition || 'none');
      const overlap = Math.min(previous.endFrame, current.endFrame) - current.startFrame;
      if (['crossfade', 'dissolve'].includes(transition) && overlap > 0 &&
          current.endFrame >= previous.endFrame) {
        previous.transitionOutFrames = Math.max(previous.transitionOutFrames, overlap);
        current.transitionInFrames = Math.max(current.transitionInFrames, overlap);
        if (transition === 'dissolve') {
          warnings.push(`Clip ${current.id}: dissolve is currently mapped as a linear crossfade.`);
        }
      } else if (transition !== 'none') {
        warnings.push(`Clip ${current.id}: transition "${transition}" has no valid overlap and will be ignored.`);
      }
    }

    for (const clip of track.clips) {
      const p = clip.properties;
      const supportedKeyframes = new Set([
        'positionX', 'positionY', 'scaleX', 'scaleY', 'opacity',
        'volume', 'brightness', 'contrast', 'saturation'
      ]);
      for (const frame of clip.keyframes) {
        if (!supportedKeyframes.has(frame.property)) {
          warnings.push(`Clip ${clip.id}: keyframe "${frame.property}" is not mapped to MLT yet.`);
        }
      }
      if (clip.kind === 'text' && p.shadow) {
        warnings.push(`Clip ${clip.id}: text shadow is not supported by the current qtext mapping.`);
      }
      if (clip.kind === 'text' && number(p.outlineWidth) > 3) {
        warnings.push(`Clip ${clip.id}: MLT qtext limits the outline to 3 px; the value was reduced.`);
      }
    }
  }

  return {
    engine: 'mlt',
    projectName: String(project.projectName || 'Untitled project'),
    fps,
    resolution,
    tracks,
    clips: normalizedClips,
    totalFrames: normalizedClips.reduce((max, clip) => Math.max(max, clip.endFrame), 0),
    warnings
  };
}

function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

function property(name, value) {
  return `      <property name="${xmlEscape(name)}">${xmlEscape(value)}</property>`;
}

function filterXml(id, inFrame, outFrame, service, values) {
  const props = [property('mlt_service', service)];
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== null) props.push(property(name, value));
  }
  return `\n    <filter id="${xmlEscape(id)}" in="${inFrame}" out="${outFrame}">\n${props.join('\n')}\n    </filter>`;
}

function makeProfile(project) {
  const { width, height } = project.resolution;
  const divisor = gcd(width, height);
  return `  <profile description="Veggix Home" width="${width}" height="${height}" frame_rate_num="${project.fps}" frame_rate_den="1" progressive="1" sample_aspect_num="1" sample_aspect_den="1" display_aspect_num="${width / divisor}" display_aspect_den="${height / divisor}" colorspace="709"/>`;
}

function frameSamples(clip, properties, extraFrames = []) {
  const last = Math.max(0, clip.durationFrames - 1);
  const set = new Set([0, last, ...extraFrames.map(f => clamp(Math.round(f), 0, last))]);
  for (const keyframe of clip.keyframes) {
    if (properties.includes(keyframe.property)) set.add(clamp(keyframe.frame, 0, last));
  }
  return [...set].sort((a, b) => a - b);
}

function animatedNumber(clip, propertyName, fallback, transform = value => value, extraFrames = []) {
  const frames = frameSamples(clip, [propertyName], extraFrames);
  return frames.map(frame => {
    const seconds = frame / clip.fps;
    const value = keyframeValueAt(clip.properties, propertyName, seconds, fallback);
    return `${frame}=${fmt(transform(value))}`;
  }).join(';');
}

function clipOpacityAtFrame(clip, frame) {
  const p = clip.properties;
  const fadeIn = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeIn) * clip.fps)));
  const fadeOut = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeOut) * clip.fps)));
  let opacity = clamp(keyframeValueAt(p, 'opacity', frame / clip.fps, 1), 0, 1);
  if (fadeIn > 0) opacity *= clamp(frame / Math.max(1, fadeIn), 0, 1);
  if (fadeOut > 0) opacity *= clamp((clip.durationFrames - 1 - frame) / Math.max(1, fadeOut), 0, 1);
  if (clip.transitionInFrames > 0) {
    opacity *= clamp(frame / Math.max(1, clip.transitionInFrames), 0, 1);
  }
  if (clip.transitionOutFrames > 0) {
    opacity *= clamp((clip.durationFrames - 1 - frame) / Math.max(1, clip.transitionOutFrames), 0, 1);
  }
  return opacity;
}

function clipOpacityCurve(clip) {
  const p = clip.properties;
  const fadeIn = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeIn) * clip.fps)));
  const fadeOut = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeOut) * clip.fps)));
  const extras = [
    fadeIn,
    clip.durationFrames - fadeOut - 1,
    clip.transitionInFrames,
    clip.durationFrames - clip.transitionOutFrames - 1
  ];
  const frames = frameSamples(clip, ['opacity'], extras);
  return frames.map(frame => `${frame}=${fmt(clipOpacityAtFrame(clip, frame))}`).join(';');
}

function audioLevelCurve(clip) {
  const p = clip.properties;
  const fadeInSeconds = number(p.audioFadeIn ?? p.fadeIn);
  const fadeOutSeconds = number(p.audioFadeOut ?? p.fadeOut);
  const fadeIn = Math.min(clip.durationFrames, Math.max(0, Math.round(fadeInSeconds * clip.fps)));
  const fadeOut = Math.min(clip.durationFrames, Math.max(0, Math.round(fadeOutSeconds * clip.fps)));
  const frames = frameSamples(clip, ['volume'], [fadeIn, clip.durationFrames - fadeOut - 1]);
  return frames.map(frame => {
    const seconds = frame / clip.fps;
    const linear = clamp(keyframeValueAt(p, 'volume', seconds, 1), 0, 2);
    let gain = linear;
    if (fadeIn > 0) gain *= clamp(frame / Math.max(1, fadeIn), 0, 1);
    if (fadeOut > 0) gain *= clamp((clip.durationFrames - 1 - frame) / Math.max(1, fadeOut), 0, 1);
    const db = gain <= 0.001 ? -60 : Math.max(-60, 20 * Math.log10(gain));
    return `${frame}=${fmt(db)}`;
  }).join(';');
}

function transformRectCurve(clip) {
  const properties = ['positionX', 'positionY', 'scaleX', 'scaleY', 'opacity'];
  const p = clip.properties;
  const fadeIn = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeIn) * clip.fps)));
  const fadeOut = Math.min(clip.durationFrames, Math.max(0, Math.round(number(p.fadeOut) * clip.fps)));
  const extraFrames = [
    fadeIn,
    clip.durationFrames - fadeOut - 1,
    clip.transitionInFrames,
    clip.durationFrames - clip.transitionOutFrames - 1
  ];
  const frames = frameSamples(clip, properties, extraFrames);
  return frames.map(frame => {
    const seconds = frame / clip.fps;
    const tf = transformOf(p);
    const x = keyframeValueAt(p, 'positionX', seconds, tf.posX);
    const y = keyframeValueAt(p, 'positionY', seconds, tf.posY);
    const sx = Math.max(0.01, keyframeValueAt(p, 'scaleX', seconds, tf.scaleX));
    const sy = Math.max(0.01, keyframeValueAt(p, 'scaleY', seconds, tf.scaleY));
    const width = 100 * sx;
    const height = 100 * sy;
    const left = (100 - width) / 2 + (x - 50);
    const top = (100 - height) / 2 + (y - 50);
    const opacity = clipOpacityAtFrame(clip, frame) * 100;
    return `${frame}=${fmt(left)}%/${fmt(top)}%:${fmt(width)}%x${fmt(height)}%:${fmt(opacity)}%`;
  }).join(';');
}

function hasKeyframes(clip, names) {
  return clip.keyframes.some(frame => names.includes(frame.property));
}

function clipFiltersXml(clip, index) {
  const p = clip.properties;
  const last = clip.durationFrames - 1;
  const filters = [];
  const id = suffix => `filter_${suffix}_${index}`;

  if (clip.kind === 'text') {
    const x = clamp(number(p.textX, 50), 0, 100) - 50;
    const y = clamp(number(p.textY, 50), 0, 100) - 50;
    const align = ['left', 'center', 'right'].includes(p.textAlign) ? p.textAlign : 'center';
    const background = p.background ? (p.backgroundColor || '#000000') : '0x00000000';
    const weight = p.bold ? 700 : 400;
    const fade = clipOpacityCurve(clip);
    // Keyframe-ovi pozicije (positionX / positionY u % okvira) pomeraju tekst; bez njih važe klizači.
    const animatedPosition = hasKeyframes(clip, ['positionX', 'positionY']);
    const geometry = animatedPosition
      ? frameSamples(clip, ['positionX', 'positionY']).map(frame => {
        const seconds = frame / clip.fps;
        const fx = clamp(keyframeValueAt(p, 'positionX', seconds, number(p.textX, 50)), 0, 100) - 50;
        const fy = clamp(keyframeValueAt(p, 'positionY', seconds, number(p.textY, 50)), 0, 100) - 50;
        return `${frame}=${fmt(fx)}%/${fmt(fy)}%:100%x100%:100%`;
      }).join(';')
      : `${fmt(x)}%/${fmt(y)}%:100%x100%:100%`;
    const qtext = {
      argument: p.text || '',
      geometry,
      family: p.fontFamily || 'DejaVu Sans',
      size: Math.max(8, Math.min(500, Math.round(number(p.fontSize, 64)))),
      weight,
      fgcolour: p.fontColor || '#ffffff',
      bgcolour: background,
      olcolour: p.outlineColor || '#000000',
      outline: Math.min(3, Math.max(0, number(p.outlineWidth))),
      halign: align,
      valign: 'middle',
      pad: p.background ? Math.round(Math.max(8, number(p.fontSize, 64) * 0.18)) : 0,
      opacity: fade
    };
    filters.push(filterXml(id('qtext'), 0, last, 'qtext', qtext));
    return filters.join('');
  }

  if (clip.kind === 'audio') {
    const hasAudioSettings = number(p.volume, 1) !== 1 ||
      hasKeyframes(clip, ['volume']) || number(p.audioFadeIn ?? p.fadeIn) > 0 ||
      number(p.audioFadeOut ?? p.fadeOut) > 0;
    if (hasAudioSettings) {
      filters.push(filterXml(id('volume'), 0, last, 'volume', {
        level: audioLevelCurve(clip)
      }));
    }
    return filters.join('');
  }

  // Brightness, contrast, saturation and grayscale share one FFmpeg eq filter.
  const colorKeyframes = hasKeyframes(clip, ['brightness', 'contrast', 'saturation']);
  const saturation = p.grayscale ? 0 : number(p.saturation, 1);
  if (number(p.brightness) !== 0 || number(p.contrast, 1) !== 1 ||
      saturation !== 1 || colorKeyframes || p.grayscale) {
    filters.push(filterXml(id('eq'), 0, last, 'avfilter.eq', {
      'av.brightness': animatedNumber(clip, 'brightness', 0),
      'av.contrast': animatedNumber(clip, 'contrast', 1),
      'av.saturation': p.grayscale ? '0' : animatedNumber(clip, 'saturation', 1),
      'av.eval': 'frame'
    }));
  }

  const sharpen = clamp(p.sharpen, 0, 5);
  if (sharpen > 0) {
    filters.push(filterXml(id('sharpen'), 0, last, 'avfilter.unsharp', {
      'av.luma_msize_x': 5,
      'av.luma_msize_y': 5,
      'av.luma_amount': fmt(sharpen)
    }));
  }

  const vignette = clamp(p.vignette, 0, 100);
  if (vignette > 0) {
    const angle = Math.PI / 5 + (vignette / 100) * 0.8;
    filters.push(filterXml(id('vignette'), 0, last, 'avfilter.vignette', {
      'av.angle': fmt(Math.min(Math.PI / 2, angle)),
      'av.eval': 'frame'
    }));
  }

  if (p.sepia) {
    filters.push(filterXml(id('sepia'), 0, last, 'sepia', { u: 75, v: 150 }));
  }

  const transformProps = ['positionX', 'positionY', 'scaleX', 'scaleY'];
  const hasOpacity = hasKeyframes(clip, ['opacity']) || number(p.fadeIn) > 0 ||
    number(p.fadeOut) > 0 || clip.transitionInFrames > 0 || clip.transitionOutFrames > 0;
  const tf = transformOf(p);
  const needsTransform = hasKeyframes(clip, transformProps) || hasOpacity ||
    Math.abs(tf.posX - 50) > 0.001 ||
    Math.abs(tf.posY - 50) > 0.001 ||
    Math.abs(tf.scaleX - 1) > 0.001 ||
    Math.abs(tf.scaleY - 1) > 0.001 ||
    tf.rotation !== 0;
  // MLT: mirror=flip je horizontalno, mirror=flop vertikalno ogledalo (provereno renderom).
  if (tf.flipH) filters.push(filterXml(id('flip_h'), 0, last, 'mirror', { mirror: 'flip' }));
  if (tf.flipV) filters.push(filterXml(id('flip_v'), 0, last, 'mirror', { mirror: 'flop' }));
  if (needsTransform) {
    filters.push(filterXml(id('affine'), 0, last, 'affine', {
      'transition.rect': transformRectCurve(clip),
      // U affine-u fix_rotate_x je rotacija u ravni slike; pozitivno je u smeru kazaljke na satu (provereno renderom).
      'transition.fix_rotate_x': tf.rotation !== 0 ? fmt(tf.rotation) : undefined,
      'transition.distort': 0,
      'transition.fill': 1,
      'transition.halign': 'center',
      'transition.valign': 'middle',
      'transition.always_active': 1
    }));
  }

  const hasAudioSettings = number(p.volume, 1) !== 1 || hasKeyframes(clip, ['volume']) ||
    number(p.audioFadeIn ?? p.fadeIn) > 0 || number(p.audioFadeOut ?? p.fadeOut) > 0;
  if (hasAudioSettings) {
    filters.push(filterXml(id('volume'), 0, last, 'volume', {
      level: audioLevelCurve(clip)
    }));
  }

  return filters.join('');
}

function producerXml(clip, index) {
  const id = `producer_${index}`;
  const inFrame = clip.sourceInFrame;
  const outFrame = inFrame + clip.durationFrames - 1;
  const props = [];

  if (clip.kind === 'text') {
    props.push(property('mlt_service', 'color'));
    props.push(property('resource', '0x00000000'));
    props.push(property('mlt_image_format', 'rgba'));
  } else if (clip.type === 'color' || String(clip.mediaPath || '').startsWith('color:')) {
    props.push(property('mlt_service', 'color'));
    props.push(property('resource', colorResource(clip)));
  } else {
    props.push(property('mlt_service', 'avformat'));
    props.push(property('resource', clip.mediaPath));
    if (clip.type === 'image') props.push(property('eof', 'pause'));
  }

  return `  <producer id="${id}" in="${inFrame}" out="${outFrame}">\n${props.join('\n')}${clipFiltersXml(clip, index)}\n  </producer>`;
}

function playlistXml(track, lane, trackIndex, laneIndex, clipIndexes, totalFrames) {
  const id = `playlist_t${trackIndex}_l${laneIndex}`;
  const parts = [`  <playlist id="${id}">`];
  let cursor = 0;
  for (const clip of lane.clips) {
    if (clip.startFrame > cursor) parts.push(`    <blank length="${clip.startFrame - cursor}"/>`);
    const producerIndex = clipIndexes.get(clip);
    const inFrame = clip.sourceInFrame;
    const outFrame = inFrame + clip.durationFrames - 1;
    parts.push(`    <entry producer="producer_${producerIndex}" in="${inFrame}" out="${outFrame}"/>`);
    cursor = Math.max(cursor, clip.endFrame);
  }
  if (cursor < totalFrames) parts.push(`    <blank length="${totalFrames - cursor}"/>`);
  parts.push('  </playlist>');
  return { id, xml: parts.join('\n') };
}

function generateMltXml(inputProject) {
  const project = normalizeProject(inputProject);
  const totalFrames = Math.max(1, project.totalFrames);
  const lastFrame = totalFrames - 1;
  const producers = [];
  const playlists = [];
  const tracksForTractor = [];
  const clipIndexes = new Map();

  project.clips.forEach((clip, index) => {
    clip.fps = project.fps;
    clipIndexes.set(clip, index);
    producers.push(producerXml(clip, index));
  });

  producers.unshift(`  <producer id="background" in="0" out="${lastFrame}">\n${property('mlt_service', 'color')}\n${property('resource', 'black')}\n  </producer>`);
  tracksForTractor.push({ id: 'background', type: 'background' });

  project.tracks.forEach((track, trackIndex) => {
    track.lanes.forEach((lane, laneIndex) => {
      if (!lane.clips.length) return;
      const playlist = playlistXml(track, lane, trackIndex, laneIndex, clipIndexes, totalFrames);
      playlists.push(playlist.xml);
      tracksForTractor.push({ id: playlist.id, type: track.type });
    });
  });

  const tractorTracks = tracksForTractor.map(track => {
    const hide = track.type === 'audio' ? ' hide="video"' :
      track.type === 'text' ? ' hide="audio"' : '';
    return `    <track producer="${track.id}"${hide}/>`;
  }).join('\n');

  const transitions = [];
  for (let index = 1; index < tracksForTractor.length; index++) {
    const type = tracksForTractor[index].type;
    if (type === 'audio') continue;
    transitions.push(`    <transition id="composite_${index}" in="0" out="${lastFrame}">\n${property('a_track', 0)}\n${property('b_track', index)}\n${property('mlt_service', 'qtblend')}\n${property('always_active', 1)}\n    </transition>`);
  }

  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<mlt LC_NUMERIC="C" version="7.0.0" title="${xmlEscape(project.projectName)}">`,
    makeProfile(project),
    ...producers,
    ...playlists,
    `  <tractor id="tractor0" in="0" out="${lastFrame}">`,
    tractorTracks,
    ...transitions,
    '  </tractor>',
    '</mlt>',
    ''
  ].join('\n');
}

module.exports = {
  normalizeProject,
  resolutionSize,
  generateMltXml,
  keyframeValueAt,
  clipOpacityCurve,
  audioLevelCurve,
  transformRectCurve
};
