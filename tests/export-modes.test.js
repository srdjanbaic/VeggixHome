'use strict';

const assert = require('assert');
const {
  GIF_MAX_SECONDS, clampGifFps, visualTimelineEnd, buildAudioExport, buildGifArgs
} = require('../src/engine/export-modes');

const always = () => true;

// GIF FPS: granice 5–30, neispravno → 15
assert.strictEqual(clampGifFps(undefined), 15);
assert.strictEqual(clampGifFps('x'), 15);
assert.strictEqual(clampGifFps(1), 5);
assert.strictEqual(clampGifFps(100), 30);
assert.strictEqual(clampGifFps(12.4), 12);
assert.strictEqual(GIF_MAX_SECONDS, 60);

// Kraj vizuelne linije ignoriše audio klipove
assert.strictEqual(visualTimelineEnd([]), 0);
assert.strictEqual(visualTimelineEnd(undefined), 0);
assert.strictEqual(visualTimelineEnd([
  { type: 'video', start: 2, duration: 3 },
  { type: 'audio', start: 0, duration: 99 },
  { type: 'text', start: 1, duration: 10 }
]), 11);

// Audio izvoz: audio klip + video klip sa zvukom, video bez zvuka se preskače
const clips = [
  { type: 'audio', mediaPath: '/a.mp3', start: 1, duration: 4, sourceIn: 0.5, volume: 0.5, fadeIn: 1 },
  { type: 'video', mediaPath: '/v.mp4', start: 0, duration: 2, speed: 2, sourceIn: 1 },
  { type: 'video', mediaPath: '/silent.mp4', start: 0, duration: 2 },
  { type: 'image', mediaPath: '/i.png', start: 0, duration: 2 }
];
const job = buildAudioExport({ clips, outputPath: '/out.mp3' }, p => p !== '/silent.mp4', always);
assert.strictEqual(job.sourceCount, 2);
assert.strictEqual(job.total, 5);
assert.ok(job.args.includes('libmp3lame') && job.args.includes('192k'));
assert.ok(job.args.includes('-vn'));
const graph = job.graph.join(';');
assert.ok(/atrim=start=0\.5:duration=4/.test(graph));
assert.ok(/atrim=start=1:duration=4[,;]/.test(graph), 'speed 2 reads 4 s of source for 2 s');
assert.ok(/adelay=1000\|1000/.test(graph));
assert.ok(/volume=0\.5/.test(graph));
assert.ok(/afade=t=in:st=0:d=1/.test(graph));
assert.ok(/atempo=2/.test(graph));
assert.ok(/amix=inputs=2:/.test(graph));
assert.strictEqual(job.args.filter(a => a === '-i').length, 2);

// Ostali formati
assert.ok(buildAudioExport({ clips, outputPath: '/o.wav' }, always, always).args.includes('pcm_s16le'));
assert.ok(buildAudioExport({ clips, outputPath: '/o.FLAC' }, always, always).args.includes('flac'));
assert.ok(buildAudioExport({ clips, outputPath: '/o.m4a' }, always, always).args.includes('aac'));

// Greške
assert.throws(() => buildAudioExport({ clips, outputPath: '/o.ogg' }, always, always), /\.mp3, \.m4a, \.wav or \.flac/);
assert.throws(() => buildAudioExport({ clips, outputPath: '/o' }, always, always), /Audio export needs/);
assert.throws(() => buildAudioExport({ clips: [{ type: 'image', mediaPath: '/i.png', start: 0, duration: 1 }], outputPath: '/o.mp3' }, always, always), /no audio/);
assert.throws(() => buildAudioExport({ clips, outputPath: '/o.mp3' }, () => false, () => false), /no audio/);
assert.throws(() => buildAudioExport({ clips: [{ type: 'video', mediaPath: '/v.mp4', start: 0, duration: 1 }], outputPath: '/o.mp3' }, () => false, always), /no audio/);

// GIF argumenti
const gif = buildGifArgs('/in.mp4', '/out.gif', 99);
assert.ok(gif.join(' ').includes('fps=30,split'));
assert.ok(gif.includes('-an') && gif.includes('-loop') && gif.includes('/out.gif'));
assert.ok(/palettegen/.test(gif.join(' ')) && /paletteuse/.test(gif.join(' ')));

assert.ok(!gif.includes('-t'));
const gifCut = buildGifArgs('/in.mp4', '/out.gif', 15, 3);
assert.strictEqual(gifCut[gifCut.indexOf('-t') + 1], '3');

console.log('export-modes tests passed');
