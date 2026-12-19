'use strict';

const assert = require('assert');
const { clipSpeed, isSpeedChanged, atempoChain, audioSpeedFilters } = require('../src/engine/clip-speed');
const { normalizeProject } = require('../src/engine/mlt-adapter');

// clipSpeed: neispravne vrednosti → 1, granice 0.25–4
assert.strictEqual(clipSpeed({}), 1);
assert.strictEqual(clipSpeed({ speed: 'x' }), 1);
assert.strictEqual(clipSpeed({ speed: 0 }), 1);
assert.strictEqual(clipSpeed({ speed: -2 }), 1);
assert.strictEqual(clipSpeed({ speed: 10 }), 4);
assert.strictEqual(clipSpeed({ speed: 0.01 }), 0.25);
assert.strictEqual(clipSpeed({ speed: 1.5 }), 1.5);
assert.strictEqual(isSpeedChanged({ speed: 1 }), false);
assert.strictEqual(isSpeedChanged({ speed: 2 }), true);

// atempo lanac: svaki filter mora biti u opsegu 0.5–2 i proizvod mora dati brzinu
for (const speed of [0.25, 0.3, 0.5, 0.75, 1.5, 2, 3, 4]) {
  const filters = atempoChain(speed);
  const factors = filters.map(f => Number(f.replace('atempo=', '')));
  for (const f of factors) assert.ok(f >= 0.5 - 1e-9 && f <= 2 + 1e-9, `${speed}: ${f}`);
  const product = factors.reduce((a, b) => a * b, 1);
  assert.ok(Math.abs(product - speed) < 1e-4, `${speed} -> ${product}`);
}
assert.deepStrictEqual(atempoChain(1), []);
assert.deepStrictEqual(atempoChain(0.25), ['atempo=0.5', 'atempo=0.5']);
assert.deepStrictEqual(atempoChain(4), ['atempo=2', 'atempo=2']);

assert.deepStrictEqual(audioSpeedFilters({}), []);
assert.deepStrictEqual(audioSpeedFilters({ reverse: true }), ['areverse']);
assert.deepStrictEqual(audioSpeedFilters({ speed: 2, reverse: true }), ['areverse', 'atempo=2']);

// MLT adapter: brzina i reverse daju upozorenje (pa se MLT export ne pokreće)
const base = {
  fps: 25, resolution: '1920 × 1080',
  tracks: [{ id: 0, name: 'V1', type: 'video' }],
  clips: [{ id: 'a', type: 'video', mediaPath: '/x.mp4', trackId: 0, start: 0, duration: 2, sourceIn: 0 }]
};
assert.strictEqual(normalizeProject(base).warnings.filter(w => /brzine|reverse/.test(w)).length, 0);
const fast = normalizeProject({ ...base, clips: [{ ...base.clips[0], speed: 2 }] });
assert.ok(fast.warnings.some(w => /MLT/.test(w) && /brzine/.test(w)), JSON.stringify(fast.warnings));
const rev = normalizeProject({ ...base, clips: [{ ...base.clips[0], reverse: true }] });
assert.ok(rev.warnings.some(w => /reverse/.test(w)));

console.log('clip-speed tests passed');
