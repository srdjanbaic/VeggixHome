'use strict';

// Keyframe-ovi za tekst: vrednosti, FFmpeg izraz, MLT geometrija i pravi FFmpeg drawtext (ako je FFmpeg dostupan).
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  hasTextKeyframes, textKeyframeValue, textKeyframeExpression
} = require('../src/engine/text-keyframes');
const { normalizeProject, generateMltXml } = require('../src/engine/mlt-adapter');

const clip = {
  type: 'text', start: 2, duration: 4, text: 'Hi', textX: 50, textY: 50,
  keyframes: [
    { property: 'positionX', time: 0, value: 10 },
    { property: 'positionX', time: 2, value: 90 },
    { property: 'positionX', time: 4, value: 50 },
    { property: 'opacity', time: 0, value: 0 },
    { property: 'opacity', time: 1, value: 1 }
  ]
};

assert.equal(hasTextKeyframes(clip, 'positionX'), true);
assert.equal(hasTextKeyframes(clip, 'positionY'), false);
assert.equal(textKeyframeValue(clip, 'positionX', 0, 50, 0, 100), 10);
assert.equal(textKeyframeValue(clip, 'positionX', 1, 50, 0, 100), 50);
assert.equal(textKeyframeValue(clip, 'positionX', 3, 50, 0, 100), 70);
assert.equal(textKeyframeValue(clip, 'positionX', 9, 50, 0, 100), 50);
assert.equal(textKeyframeValue(clip, 'positionY', 1, 33, 0, 100), 33, 'without keyframes the fallback is used');
assert.equal(textKeyframeValue(clip, 'opacity', 0.5, 1, 0, 1), 0.5);
assert.equal(textKeyframeValue({ keyframes: [{ property: 'opacity', time: 0, value: 5 }] }, 'opacity', 1, 1, 0, 1), 1, 'values are clamped');

// FFmpeg izraz mora davati iste vrednosti kao textKeyframeValue (izračunato ovde kroz JS).
function evalExpr(expr, t) {
  const fn = new Function('t', 'lt', 'ifx', `return ${expr.replace(/\bif\(/g, 'ifx(')};`);
  // ifx je pohlepan u JS-u, ali su svi izrazi konačni pa rezultat ostaje isti.
  return fn(t, (a, b) => (a < b ? 1 : 0), (c, a, b) => (c ? a : b));
}
for (const prop of ['positionX', 'opacity']) {
  const max = prop === 'opacity' ? 1 : 100;
  const expr = textKeyframeExpression(clip, prop, prop === 'opacity' ? 1 : 50, 0, max);
  for (const clipTime of [0, 0.5, 1, 1.5, 2, 3, 4, 5]) {
    const want = textKeyframeValue(clip, prop, clipTime, prop === 'opacity' ? 1 : 50, 0, max);
    assert.ok(Math.abs(evalExpr(expr, clip.start + clipTime) - want) < 1e-3, `${prop} at ${clipTime}`);
  }
}
assert.equal(textKeyframeExpression({ start: 0, keyframes: [] }, 'positionX', 40, 0, 100), '40');
assert.equal(textKeyframeExpression({ start: 0, keyframes: [{ property: 'positionX', time: 1, value: 25 }] }, 'positionX', 40, 0, 100), '25');

// MLT: geometrija teksta dobija animirani niz kada postoje keyframe-ovi pozicije.
const project = {
  projectName: 'Text keyframes', fps: 25, resolution: '640 × 360',
  tracks: [{ id: 0, name: 'TEXT 1', type: 'text' }],
  clips: [{ ...clip, id: 't1', trackId: 0, name: 'Title', sourceIn: 0, fontFamily: 'DejaVu Sans', fontSize: 64 }]
};
const xml = generateMltXml(project);
assert.match(xml, /name="geometry">0=-40%\/0%:100%x100%:100%;50=40%\/0%:100%x100%:100%/, 'animated qtext geometry');
assert.match(xml, /name="opacity">0=0;25=1/, 'animated qtext opacity');
assert.equal(normalizeProject(project).warnings.filter(w => /keyframe/.test(w)).length, 0);

// Bez keyframe-ova geometrija ostaje statična.
const plain = generateMltXml({ ...project, clips: [{ ...project.clips[0], keyframes: [] }] });
assert.match(plain, /name="geometry">0%\/0%:100%x100%:100%</);

// Pravi FFmpeg: izraz sa zarezima mora da prođe kroz drawtext.
let hasFfmpeg = true;
try { execFileSync('ffmpeg', ['-hide_banner', '-filters'], { stdio: 'pipe' }); } catch { hasFfmpeg = false; }
if (hasFfmpeg) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-tk-'));
  const textFile = path.join(dir, 't.txt');
  fs.writeFileSync(textFile, 'Hi');
  const esc = v => v.replace(/,/g, '\\,');
  const x = `w*(${textKeyframeExpression(clip, 'positionX', 50, 0, 100)})/100-text_w/2`;
  const alpha = textKeyframeExpression(clip, 'opacity', 1, 0, 1);
  const filter = `drawtext=textfile='${textFile}':fontsize=40:fontcolor=white:x='${esc(x)}':y='h/2':alpha='${esc(alpha)}'`;
  const out = path.join(dir, 'o.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x180:d=7:r=10', '-vf', filter, '-pix_fmt', 'yuv420p', out], { stdio: 'pipe' });
  assert.ok(fs.statSync(out).size > 0);
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('text keyframes tests passed');
