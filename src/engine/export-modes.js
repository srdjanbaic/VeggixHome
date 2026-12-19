'use strict';

const { clipSpeed, audioSpeedFilters } = require('./clip-speed');

const GIF_MAX_SECONDS = 60;
const GIF_DEFAULT_FPS = 15;

// Kodek i opcije po ekstenziji audio izvoza.
const AUDIO_FORMATS = {
  '.mp3': ['-c:a', 'libmp3lame', '-b:a', '192k'],
  '.m4a': ['-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'],
  '.wav': ['-c:a', 'pcm_s16le'],
  '.flac': ['-c:a', 'flac']
};

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampGifFps(value) {
  return Math.min(30, Math.max(5, Math.round(num(value, GIF_DEFAULT_FPS))));
}

// Kraj vremenske linije po vizuelnim klipovima (audio ne ulazi u GIF).
function visualTimelineEnd(clips) {
  return (Array.isArray(clips) ? clips : [])
    .filter(c => ['video', 'image', 'color', 'text'].includes(c.type))
    .reduce((end, c) => Math.max(end, num(c.start, 0) + Math.max(0, num(c.duration, 0))), 0);
}

/**
 * Argumenti za FFmpeg koji miksuju samo zvuk vremenske linije u jedan audio fajl.
 * Isti izvori i isti lanac filtera kao u video izvozu: audio klipovi sa audio traka i zvuk iz video klipova.
 *   options.clips, options.outputPath
 *   hasAudio(path)  -> da li video fajl ima audio stream
 *   exists(path)    -> da li fajl postoji
 */
function buildAudioExport(options, hasAudio, exists) {
  const outputPath = options && options.outputPath;
  const extension = String(outputPath || '').toLowerCase().match(/\.[a-z0-9]+$/);
  const codecArgs = extension && AUDIO_FORMATS[extension[0]];
  if (!codecArgs) {
    throw new Error('Audio export needs an output file ending in .mp3, .m4a, .wav or .flac.');
  }

  const sources = [];
  for (const clip of Array.isArray(options.clips) ? options.clips : []) {
    if (!clip || !clip.mediaPath) continue;
    const isAudio = clip.type === 'audio';
    const isVideo = clip.type === 'video';
    if (!isAudio && !isVideo) continue;
    if (!exists(clip.mediaPath)) continue;
    if (isVideo && !hasAudio(clip.mediaPath)) continue;
    sources.push({
      ...clip,
      start: Math.max(0, num(clip.start, 0)),
      duration: Math.max(0.05, num(clip.duration, 0.05)),
      sourceIn: Math.max(0, num(clip.sourceIn, 0)),
      speed: clipSpeed(clip),
      reverse: Boolean(clip.reverse)
    });
  }

  if (!sources.length) {
    throw new Error('The timeline has no audio to export. Add an audio clip or a video clip that has sound.');
  }

  const args = ['-v', 'error', '-nostdin', '-y'];
  const graph = [];
  const labels = [];

  sources.forEach((clip, i) => {
    args.push('-i', clip.mediaPath);
    const volume = Math.max(0, Math.min(2, num(clip.volume, 1)));
    const delay = Math.round(clip.start * 1000);
    const fadeInRaw = clip.type === 'audio' ? (clip.audioFadeIn ?? clip.fadeIn) : clip.audioFadeIn;
    const fadeOutRaw = clip.type === 'audio' ? (clip.audioFadeOut ?? clip.fadeOut) : clip.audioFadeOut;
    const fadeIn = Math.max(0, Math.min(clip.duration, num(fadeInRaw, 0)));
    const fadeOut = Math.max(0, Math.min(clip.duration, num(fadeOutRaw, 0)));

    const filters = [
      `atrim=start=${clip.sourceIn}:duration=${clip.duration * clip.speed}`,
      'asetpts=PTS-STARTPTS',
      'aformat=sample_rates=48000:channel_layouts=stereo',
      ...audioSpeedFilters(clip),
      `volume=${volume}`
    ];
    if (fadeIn > 0) filters.push(`afade=t=in:st=0:d=${fadeIn}`);
    if (fadeOut > 0) filters.push(`afade=t=out:st=${Math.max(0, clip.duration - fadeOut)}:d=${fadeOut}`);
    filters.push(`adelay=${delay}|${delay}`);

    graph.push(`[${i}:a:0]${filters.join(',')}[a${i}]`);
    labels.push(`[a${i}]`);
  });

  graph.push(`${labels.join('')}amix=inputs=${labels.length}:duration=longest:dropout_transition=2[aout]`);

  const total = Math.max(0.1, ...sources.map(c => c.start + c.duration));
  args.push(
    '-filter_complex', graph.join(';'),
    '-map', '[aout]', '-vn',
    '-t', String(total),
    '-ar', '48000', '-ac', '2',
    ...codecArgs,
    outputPath
  );

  return { args, graph, total, sourceCount: sources.length };
}

// Pretvaranje privremenog videa (već u veličini GIF-a) u GIF sa optimalnom paletom.
function buildGifArgs(inputPath, outputPath, fps, duration) {
  const rate = clampGifFps(fps);
  const limit = Number(duration) > 0 ? ['-t', String(duration)] : [];
  return [
    '-v', 'error', '-nostdin', '-y',
    '-i', inputPath,
    ...limit,
    '-an',
    '-vf', `fps=${rate},split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
    '-loop', '0',
    outputPath
  ];
}

module.exports = {
  GIF_MAX_SECONDS, GIF_DEFAULT_FPS, AUDIO_FORMATS,
  clampGifFps, visualTimelineEnd, buildAudioExport, buildGifArgs
};
