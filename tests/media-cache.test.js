'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cacheKey, createMediaCache, createQueue } = require('../src/engine/media-cache');

(async () => {
  // Ključ se menja kad se izmene putanja, veličina ili vreme
  const base = { size: 10, mtimeMs: 1000.7 };
  const k1 = cacheKey('/a.mp4', base);
  assert.strictEqual(k1, cacheKey('/a.mp4', { ...base }));
  assert.notStrictEqual(k1, cacheKey('/b.mp4', base));
  assert.notStrictEqual(k1, cacheKey('/a.mp4', { ...base, size: 11 }));
  assert.notStrictEqual(k1, cacheKey('/a.mp4', { ...base, mtimeMs: 2000 }));

  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-cache-')), 'cache');
  const cache = createMediaCache(root, { maxBytes: 1000 });

  // JSON se čuva i čita
  assert.strictEqual(cache.readJson('waveform', 'nema'), null);
  assert.ok(cache.writeJson('waveform', 'abc', [0.1, 0.5, 1]));
  assert.deepStrictEqual(cache.readJson('waveform', 'abc'), [0.1, 0.5, 1]);

  // Binarni fajl: privremeni pa commit
  const tmp = cache.tmpPathFor('thumb', 'k', 'jpg');
  assert.match(tmp, /k\.part\.jpg$/);
  fs.writeFileSync(tmp, 'x'.repeat(100));
  assert.strictEqual(cache.has('thumb', 'k', 'jpg'), false);
  cache.commit(tmp, cache.pathFor('thumb', 'k', 'jpg'));
  assert.strictEqual(cache.has('thumb', 'k', 'jpg'), true);

  // Prune: najstariji fajlovi se brišu dok se ne spusti ispod 80% limita
  for (let i = 0; i < 5; i++) {
    const f = cache.pathFor('proxy', `p${i}`, 'mp4');
    fs.writeFileSync(f, 'y'.repeat(300));
    const t = new Date(Date.now() - (10 - i) * 60000);
    fs.utimesSync(f, t, t); // p0 najstariji
  }
  const before = cache.stats();
  assert.ok(before.bytes > 1000);
  const result = cache.prune();
  assert.ok(result.removed > 0);
  assert.ok(cache.stats().bytes <= 800);
  assert.strictEqual(cache.has('proxy', 'p0', 'mp4'), false); // najstariji obrisan
  assert.strictEqual(cache.has('proxy', 'p4', 'mp4'), true);  // najnoviji ostao

  // Stari .part fajl se čisti
  const stale = cache.tmpPathFor('proxy', 'stale', 'mp4');
  fs.writeFileSync(stale, 'z');
  const old = new Date(Date.now() - 3 * 3600 * 1000);
  fs.utimesSync(stale, old, old);
  cache.prune();
  assert.strictEqual(fs.existsSync(stale), false);

  // clear
  cache.clear();
  assert.strictEqual(fs.existsSync(root), false);

  // Queue poštuje ograničenje istovremenih poslova
  const queue = createQueue(2);
  let running = 0;
  let maxRunning = 0;
  const task = async () => {
    running += 1;
    maxRunning = Math.max(maxRunning, running);
    await new Promise(r => setTimeout(r, 20));
    running -= 1;
    return 'ok';
  };
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => queue.run(task)));
  assert.deepStrictEqual(results, ['ok', 'ok', 'ok', 'ok', 'ok']);
  assert.strictEqual(maxRunning, 2);

  // Greška u jednom poslu ne zaustavlja red
  const q1 = createQueue(1);
  await assert.rejects(q1.run(async () => { throw new Error('x'); }));
  assert.strictEqual(await q1.run(async () => 'posle'), 'posle');

  fs.rmSync(path.dirname(root), { recursive: true, force: true });
  console.log('media-cache tests passed');
})().catch(e => { console.error(e); process.exit(1); });
