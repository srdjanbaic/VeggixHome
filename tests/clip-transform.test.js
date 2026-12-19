'use strict';

const assert = require('assert');
const {
  transformOf, hasTransform, hasCrop, normalizeRotation, ffmpegContentFilters, LIMITS
} = require('../src/engine/clip-transform');
const { normalizeProject, generateMltXml } = require('../src/engine/mlt-adapter');
const { migrateProject, CURRENT_VERSION } = require('../src/engine/project-format');

// Bez polja nema transformacije
assert.strictEqual(hasTransform({}), false);
assert.strictEqual(hasTransform({ positionX: 50, positionY: 50, scaleX: 1, scaleY: 1, rotation: 0 }), false);
assert.strictEqual(hasTransform({ rotation: 360 }), false);
assert.deepStrictEqual(ffmpegContentFilters({}, 640, 360), { filters: [], dx: 0, dy: 0 });

// Svako polje pojedinačno uključuje transformaciju
for (const patch of [{ positionX: 60 }, { positionY: 40 }, { scaleX: 0.5 }, { scaleY: 2 },
  { rotation: 10 }, { flipH: true }, { flipV: true }, { cropLeft: 5 }, { cropBottom: 1 }]) {
  assert.strictEqual(hasTransform(patch), true, JSON.stringify(patch));
}

// Rotacija se svodi na (-180, 180]
assert.strictEqual(normalizeRotation(270), -90);
assert.strictEqual(normalizeRotation(-270), 90);
assert.strictEqual(normalizeRotation(360), 0);
assert.strictEqual(normalizeRotation(-180), 180);
assert.strictEqual(normalizeRotation('x'), 0);

// Ograničenja i neispravne vrednosti
const t = transformOf({ scaleX: 100, scaleY: -3, positionX: 'a', cropLeft: 200, cropRight: 90 });
assert.strictEqual(t.scaleX, LIMITS.scaleMax);
assert.strictEqual(t.scaleY, LIMITS.scaleMin);
assert.strictEqual(t.posX, 50);
assert.ok(t.crop.left + t.crop.right <= LIMITS.cropMax + 1e-9, JSON.stringify(t.crop));
assert.ok(t.crop.left > t.crop.right); // odnos ostaje isti
assert.strictEqual(hasCrop(transformOf({ cropTop: 0 })), false);

// FFmpeg filteri: redosled crop -> flip -> skala -> rotacija
const f = ffmpegContentFilters({
  cropLeft: 10, flipH: true, flipV: true, scaleX: 0.5, scaleY: 0.5, rotation: 90, positionX: 75, positionY: 25
}, 640, 360);
assert.ok(f.filters[0].startsWith('drawbox=x=0:y=0:w=\'iw*0.1\''), f.filters[0]);
assert.ok(f.filters[0].includes('replace=1'));
assert.deepStrictEqual(f.filters.slice(1, 3), ['hflip', 'vflip']);
assert.ok(f.filters[3].startsWith('scale='), f.filters[3]);
assert.ok(f.filters[4].startsWith('rotate=a=1.570796'), f.filters[4]);
assert.strictEqual(f.filters.length, 5);
assert.strictEqual(f.dx, 160);
assert.strictEqual(f.dy, -90);
assert.ok(ffmpegContentFilters({ cropRight: 20 }, 640, 360).filters[0].includes("x='iw*0.8'"));

// MLT: crop i različita skala X/Y su upozorenja (izvoz se ne pokreće), ostalo se mapira
const base = {
  fps: 25, resolution: '640 × 360',
  tracks: [{ id: 0, name: 'V1', type: 'video' }],
  clips: [{ id: 'a', type: 'image', mediaPath: '/x.png', trackId: 0, start: 0, duration: 2, sourceIn: 0 }]
};
const warn = c => normalizeProject({ ...base, clips: [{ ...base.clips[0], ...c }] }).warnings;
assert.strictEqual(warn({}).length, 0);
assert.ok(warn({ cropLeft: 10 }).some(w => /crop/.test(w)));
assert.ok(warn({ scaleX: 1, scaleY: 0.5 }).some(w => /scale/.test(w)));
assert.strictEqual(warn({ scaleX: 0.5, scaleY: 0.5, rotation: 30, flipH: true, positionX: 70 }).length, 0);

const xml = generateMltXml({ ...base, clips: [{ ...base.clips[0], rotation: 30, flipH: true, flipV: true, scaleX: 0.5, scaleY: 0.5, positionX: 70 }] });
assert.ok(xml.includes('<property name="mirror">flip</property>'), 'horizontal flip');
assert.ok(xml.includes('<property name="mirror">flop</property>'), 'vertical flip');
assert.ok(/name="transition.fix_rotate_x">30</.test(xml), 'rotation value');
assert.ok(/name="transition.rect">0=\d/.test(xml) || xml.includes('transition.rect'), 'rect present');
const plain = generateMltXml(base);
assert.ok(!plain.includes('affine') && !plain.includes('mirror'), 'no transform -> no extra filters');

// Format projekta: v6 se migrira, nova polja ostaju
assert.strictEqual(CURRENT_VERSION, 7);
const old = migrateProject({ format: 'veggix-vegas', version: 6, clips: [{ id: 'a', rotation: 15 }], media: [], markers: [] });
assert.strictEqual(old.ok, true);
assert.strictEqual(old.data.version, 7);
assert.strictEqual(old.data.clips[0].rotation, 15);

console.log('clip-transform tests passed');
