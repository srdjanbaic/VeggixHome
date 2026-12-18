'use strict';

const assert = require('assert');
const { getMltEncodingArgs } = require('../src/engine/mlt-encoding');

const balanced = getMltEncodingArgs('balanced');
assert.deepStrictEqual(balanced, [
  'vcodec=libx264', 'preset=medium', 'crf=20', 'pix_fmt=yuv420p'
]);

const high = getMltEncodingArgs('high');
assert.deepStrictEqual(high, [
  'vcodec=libx264', 'preset=medium', 'crf=18', 'pix_fmt=yuv420p'
]);

const hardware = getMltEncodingArgs('hardware');
assert.deepStrictEqual(hardware, [
  'vcodec=h264_vaapi',
  'vaapi_device=/dev/dri/renderD128',
  'pix_fmt=vaapi',
  'qp=23'
]);

assert.deepStrictEqual(getMltEncodingArgs(), balanced);
assert.deepStrictEqual(getMltEncodingArgs(null), balanced);
assert.throws(() => getMltEncodingArgs('unknown'), /Unsupported MLT render quality/);

// Svaki poziv vraća nezavisnu kopiju opcija.
balanced.push('test-mutation');
assert.strictEqual(getMltEncodingArgs('balanced').length, 4);

console.log('MLT encoding tests: PASS');
