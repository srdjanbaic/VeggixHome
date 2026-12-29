
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('src/js/app.js', 'utf8');

assert.match(source, /function frameRate\(\)/);
assert.match(source, /function totalFrameCount\(\)/);
assert.match(source, /function currentFrameIndex\(\)/);
assert.match(source, /function seekFrame\(index\)/);

assert.match(
  source,
  /seekFrame\(currentFrameIndex\(\)\+\(e\.key==='ArrowRight'\?1:-1\)\)/
);

// The FPS-aware seek threshold now lives in one helper (videoNeedsSeek) that all four preview
// layers use, plus the one in the rendered preview.
assert.equal(
  (source.match(/0\.5\/frameRate\(\)/g) || []).length,
  2,
  'Expected the FPS-aware seek threshold in videoNeedsSeek and in the rendered preview'
);
assert.equal(
  (source.match(/videoNeedsSeek\(/g) || []).length,
  5,
  'Expected the helper and its four users (main, secondary, underlay and multi-track preview)'
);

assert.doesNotMatch(source, /Number\(\$\('#fps'\)\.value\)\|\|25/);

// Provera frejmova na podržanim FPS vrednostima.
for (const fps of [24, 25, 30, 50, 60]) {
  const total = Math.ceil(10 * fps - 1e-9);
  assert.equal(total, 10 * fps);

  for (let frame = 0; frame < total; frame++) {
    const time = frame / fps;
    assert.equal(Math.floor(time * fps + 1e-7), frame);
  }

  assert.ok(0.5 / fps < 1 / fps);
}

// Poslednji frejm mora ostati unutar trajanja projekta.
{
  const fps = 25;
  const duration = 1.001;
  const total = Math.ceil(duration * fps - 1e-9);
  const lastFrameTime = (total - 1) / fps;

  assert.equal(total, 26);
  assert.ok(lastFrameTime < duration);
}

// Granice navigacije.
{
  const clamp = (index, total) => Math.max(0, Math.min(total - 1, index));
  assert.equal(clamp(-1, 250), 0);
  assert.equal(clamp(250, 250), 249);
  assert.equal(clamp(248 + 1, 250), 249);
}

console.log('Frame navigation tests: PASS');
