'use strict';

const assert = require('node:assert/strict');
const { aggregateWaveform } = require('../src/engine/audio-waveform');

function floatBuffer(values) {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, index) => buffer.writeFloatLE(value, index * 4));
  return buffer;
}

const peaks = aggregateWaveform(
  floatBuffer([0, 0.2, -0.8, 0, 0.4, -0.5, 0, 1]),
  4
);

assert.equal(peaks.length, 4);
[0.2, 0.8, 0.5, 1].forEach((expected, index) => {
  assert.ok(
    Math.abs(peaks[index] - expected) < 1e-6,
    `Peak ${index}: expected ${expected}, received ${peaks[index]}`
  );
});

assert.deepEqual(
  aggregateWaveform(floatBuffer([0, 0, 0, 0]), 4),
  [0, 0, 0, 0]
);

assert.deepEqual(aggregateWaveform(Buffer.alloc(0), 4), []);
assert.deepEqual(aggregateWaveform(Buffer.alloc(3), 4), []);

assert.throws(
  () => aggregateWaveform('not a buffer'),
  /Buffer/
);

const clamped = aggregateWaveform(floatBuffer([2, -3, 0.5]), 2);
assert.deepEqual(clamped, [1, 0.5]);

const normalized = aggregateWaveform(
  floatBuffer([NaN, Infinity, -0.25, 0.75]),
  2
);
assert.deepEqual(normalized, [0, 0.75]);

console.log('Audio waveform tests: PASS');
