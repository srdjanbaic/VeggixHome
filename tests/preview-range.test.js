'use strict';

const assert = require('assert');
const { trimClipsToRange } = require('../src/engine/preview-range');

const video = {
  id: 'a', type: 'video', trackId: 0, start: 2, duration: 10, sourceIn: 1, speed: 2,
  fadeIn: 1, fadeOut: 1, audioFadeIn: 1, audioFadeOut: 1, transition: 'crossfade'
};
const clips = [
  video,
  { id: 'b', type: 'video', trackId: 0, start: 20, duration: 5, sourceIn: 0 },
  { id: 'c', type: 'text', trackId: 1, start: 0, duration: 10, keyframes: [
    { property: 'opacity', time: 0, value: 0 },
    { property: 'opacity', time: 10, value: 1 }
  ] }
];

// range 4..9: clip a is cut on both sides, clip b is outside, clip c is cut
const out = trimClipsToRange(clips, 4, 9);
assert.strictEqual(out.length, 2);

const a = out.find(c => c.id === 'a');
assert.strictEqual(a.start, 0);
assert.strictEqual(a.duration, 5);
assert.strictEqual(a.sourceIn, 1 + 2 * 2, 'speed 2: source moves 2 s per timeline second');
assert.strictEqual(a.fadeIn, 0);
assert.strictEqual(a.audioFadeIn, 0);
assert.strictEqual(a.transition, 'none');
assert.strictEqual(a.fadeOut, 0, 'the end of the clip is cut, so there is no fade out');

assert.strictEqual(clips[0].start, 2, 'the project is not modified');

// keyframes: the values at the cut points are kept
const c = out.find(x => x.id === 'c');
assert.strictEqual(c.start, 0);
assert.strictEqual(c.duration, 5);
assert.deepStrictEqual(c.keyframes.map(k => [k.time, Math.round(k.value * 100) / 100]), [[0, 0.4], [5, 0.9]]);

// range that starts at the beginning of a clip keeps its fade in and transition
const whole = trimClipsToRange(clips, 2, 12).find(x => x.id === 'a');
assert.strictEqual(whole.fadeIn, 1);
assert.strictEqual(whole.fadeOut, 1);
assert.strictEqual(whole.transition, 'crossfade');
assert.strictEqual(whole.sourceIn, 1);

// reverse clips: the end of the range uses the beginning of the source
const reversed = trimClipsToRange([{ id: 'r', type: 'video', start: 0, duration: 10, sourceIn: 0, reverse: true }], 0, 4)[0];
assert.strictEqual(reversed.sourceIn, 6);
const reversed2 = trimClipsToRange([{ id: 'r', type: 'video', start: 0, duration: 10, sourceIn: 0, reverse: true }], 6, 10)[0];
assert.strictEqual(reversed2.sourceIn, 0);

assert.throws(() => trimClipsToRange(clips, 5, 5));
assert.strictEqual(trimClipsToRange(clips, 100, 110).length, 0);

console.log('preview-range tests passed');
