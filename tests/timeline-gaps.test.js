'use strict';

const assert = require('assert');
const { bridgeTinyGaps, snapToFrames } = require('../src/engine/timeline-gaps');

const clips = [
  { id: 'a', type: 'video', trackId: 0, start: 0, duration: 4.97 },   // gap 0.03 s = less than 1.5 frames at 25 fps
  { id: 'b', type: 'video', trackId: 0, start: 5, duration: 3 },
  { id: 'c', type: 'video', trackId: 0, start: 8.5, duration: 2 },    // gap 0.5 s is kept
  { id: 'd', type: 'video', trackId: 1, start: 0, duration: 1.98, reverse: true },
  { id: 'e', type: 'video', trackId: 1, start: 2, duration: 1 },      // reverse clip is not stretched
  { id: 'f', type: 'text', trackId: 2, start: 0, duration: 1.98 },
  { id: 'g', type: 'text', trackId: 2, start: 2, duration: 1 }        // text is not touched
];

const out = bridgeTinyGaps(clips, 25);
const get = id => out.find(c => c.id === id);

assert.ok(Math.abs(get('a').duration - 5) < 1e-9, 'tiny gap is closed');
assert.strictEqual(get('b').duration, 3);
assert.strictEqual(get('c').duration, 2);
assert.strictEqual(get('d').duration, 1.98);
assert.strictEqual(get('f').duration, 1.98);
assert.strictEqual(clips[0].duration, 4.97, 'the project is not modified');

// overlapping or touching clips are not changed
const touching = bridgeTinyGaps([
  { id: 'x', type: 'video', trackId: 0, start: 0, duration: 2 },
  { id: 'y', type: 'video', trackId: 0, start: 2, duration: 2 },
  { id: 'z', type: 'video', trackId: 0, start: 3.5, duration: 2 }
], 30);
assert.deepStrictEqual(touching.map(c => c.duration), [2, 2, 2]);

// frame grid: touching clips stay touching, nothing collapses to zero length
const snapped = snapToFrames([
  { id: 'p', type: 'video', trackId: 0, start: 0, duration: 3.37 },
  { id: 'q', type: 'video', trackId: 0, start: 3.37, duration: 4.63 },
  { id: 'r', type: 'video', trackId: 0, start: 8, duration: 0.001 },
  { id: 't', type: 'text', trackId: 1, start: 0.013, duration: 1 }
], 25);
assert.ok(Math.abs(snapped[0].start + snapped[0].duration - snapped[1].start) < 1e-9, 'touching clips still touch');
assert.ok(Math.abs(snapped[1].start * 25 - Math.round(snapped[1].start * 25)) < 1e-9, 'start is on a frame');
assert.ok(Math.abs(snapped[1].duration * 25 - Math.round(snapped[1].duration * 25)) < 1e-9, 'duration is whole frames');
assert.ok(snapped[2].duration >= 1 / 25 - 1e-9, 'minimum one frame');
assert.strictEqual(snapped[3].start, 0.013, 'text is not touched');

console.log('timeline-gaps tests passed');
