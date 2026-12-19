'use strict';
// Test transformacija klipa (crop, flip, rotacija, skala, pozicija):
//   1) Inspector menja klip, 2) preview (CSS) pokazuje pravi smer, 3) FFmpeg export, 4) MLT export se slaže sa FFmpeg-om.
// Slika klipa ima 4 kvadranta: gore-levo crveno, gore-desno zeleno, dole-levo plavo, dole-desno žuto.
// Pokretanje: npm run test:ui   (zahteva ffmpeg; MLT provere se preskaču ako melt nije instaliran)
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-transform-test-'));
app.setPath('userData', path.join(tmp, 'userdata'));
require(path.join(__dirname, '..', 'main.js'));

const W = 640, H = 360;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra)));

const PALETTE = {
  red: [255, 0, 0], green: [0, 255, 0], blue: [0, 0, 255], yellow: [255, 255, 0],
  black: [0, 0, 0], magenta: [255, 0, 255]
};
function nearest(rgb) {
  let best = null, bestD = Infinity;
  for (const [name, c] of Object.entries(PALETTE)) {
    const d = (rgb[0] - c[0]) ** 2 + (rgb[1] - c[1]) ** 2 + (rgb[2] - c[2]) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}
// buf: rgb24 (w*h*3); prosek 3x3 oko tačke
function colorAt(buf, w, h, x, y) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const xx = Math.min(w - 1, Math.max(0, Math.round(x) + dx)), yy = Math.min(h - 1, Math.max(0, Math.round(y) + dy));
    const i = (yy * w + xx) * 3;
    r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; n++;
  }
  return nearest([r / n, g / n, b / n]);
}
function frameOf(video, seconds = 0.5) {
  return execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-ss', String(seconds), '-i', video, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 64 * 1024 * 1024 });
}
function gridClasses(buf, w, h, cols = 8, rows = 6) {
  const out = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) out.push(colorAt(buf, w, h, (i + 0.5) * w / cols, (j + 0.5) * h / rows));
  return out;
}
function hasMelt() {
  try { execFileSync('melt', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; }
}

// Izvorna slika sa 4 kvadranta (640x360) i puna magenta slika (za proveru providnosti)
const quad = path.join(tmp, 'quad.png');
execFileSync('ffmpeg', ['-v', 'error', '-y',
  '-f', 'lavfi', '-i', `color=c=red:s=${W / 2}x${H / 2}`, '-f', 'lavfi', '-i', `color=c=lime:s=${W / 2}x${H / 2}`,
  '-f', 'lavfi', '-i', `color=c=blue:s=${W / 2}x${H / 2}`, '-f', 'lavfi', '-i', `color=c=yellow:s=${W / 2}x${H / 2}`,
  '-filter_complex', '[0][1]hstack[t];[2][3]hstack[u];[t][u]vstack', '-frames:v', '1', quad]);

const TRACKS = [{ id: 0, name: 'V1', type: 'video' }, { id: 1, name: 'V2', type: 'video' }];

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const run = code => win.webContents.executeJavaScript(code);
  const errors = [];
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });

  async function render(renderer, name, clips, tracks = TRACKS) {
    const out = path.join(tmp, `${renderer}-${name}.mp4`);
    const res = await run(`(async () => {
      try {
        await window.veggix.renderProject({
          outputPath: ${JSON.stringify(out)}, renderer: ${JSON.stringify(renderer)}, renderQuality: 'balanced',
          projectName: 't', clips: ${JSON.stringify(clips)}, tracks: ${JSON.stringify(tracks)}, fps: 25, resolution: '${W} × ${H}'
        });
        return { ok: true };
      } catch (e) { return { ok: false, error: String(e.message || e) }; }
    })()`);
    return { out, res };
  }
  const imgClip = (id, extra = {}) => ({ id, type: 'image', mediaPath: quad, name: 'quad.png', trackId: 0, start: 0, duration: 1, sourceIn: 0, ...extra });

  try {
    // ---------- 1) Inspector ----------
    const ui = await run(`(async () => {
      const out = [];
      const ok = (n, c, x) => out.push((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + JSON.stringify(x)));
      const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');
      state.media = [{path:${JSON.stringify(quad)}, name:'quad.png', type:'image', duration:5, url:'file://${quad}'}];
      state.clips = []; state.history = [];
      addClip(state.media[0], 0, 0);
      const c = state.clips[0];
      setSelection([c.id]);
      const set = (id, v) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('change')); };
      const tick = (id, v) => { const el = document.getElementById(id); el.checked = v; el.dispatchEvent(new Event('change')); };
      ok('transform section is shown for images', !!document.getElementById('p-rotation'));

      set('p-rotation', 90); ok('rotation stored', c.rotation === 90, c.rotation);
      set('p-rotation', 500); ok('rotation clamped to 360', c.rotation === 360, c.rotation);
      set('p-rotation', 90);
      tick('p-fliph', true); ok('flipH stored', c.flipH === true);
      tick('p-flipv', true); ok('flipV stored', c.flipV === true);
      set('p-posx', 70); set('p-posy', 20); ok('position stored', c.positionX === 70 && c.positionY === 20, [c.positionX, c.positionY]);
      set('p-scalex', 50); ok('locked scale sets both axes', c.scaleX === 0.5 && c.scaleY === 0.5, [c.scaleX, c.scaleY]);
      ok('locked scale mirrors the other input', document.getElementById('p-scaley').value === '50');
      tick('p-scalelock', false);
      set('p-scaley', 200); ok('unlocked scale changes only Y', c.scaleX === 0.5 && c.scaleY === 2, [c.scaleX, c.scaleY]);
      set('p-scalex', 1000); ok('scale clamped to 400%', c.scaleX === 4, c.scaleX);
      set('p-crop-l', 70); set('p-crop-r', 60);
      ok('crop left+right never exceeds 95', c.cropLeft + c.cropRight <= 95 + 1e-9, [c.cropLeft, c.cropRight]);
      set('p-crop-t', 10); ok('crop top stored', c.cropTop === 10);

      // Undo vraća jedan korak, a split zadržava transformaciju na obe polovine
      const before = state.history.length; undo(); ok('undo works after edits', state.history.length === before - 1);
      state.playhead = 1; setSelection([c.id]); split();
      ok('split keeps transform on both halves', state.clips.length === 2 && state.clips.every(x => x.rotation === 90 && x.flipH === true), state.clips.map(x => [x.rotation, x.flipH]));
      undo();

      // Reset
      setSelection([state.clips[0].id]);
      document.getElementById('p-transform-reset').click();
      const k = state.clips[0];
      ok('reset removes all transform fields', ['positionX','positionY','scaleX','scaleY','rotation','flipH','flipV','cropLeft','cropRight','cropTop','cropBottom'].every(f => !(f in k)), k);
      ok('transform inputs back to defaults', document.getElementById('p-rotation').value === '0' && document.getElementById('p-posx').value === '50' && document.getElementById('p-scalex').value === '100');
      return out.join('\\n');
    })()`);
    results.push(ui);

    // ---------- 2) Preview (CSS) ----------
    // capturePage mora iz glavnog procesa
    async function previewShot(fields) {
      await run(`(async () => {
        state.clips = []; state.history = [];
        addClip(state.media[0], 0, 0);
        const c = state.clips[0];
        Object.assign(c, ${JSON.stringify(fields)});
        setSelection([c.id]);
        seek(0.2);
        previewAtPlayhead();
        await new Promise(r => setTimeout(r, 800));
      })()`);
      const rect = await run(`(() => { const r = document.getElementById('preview-frame').getBoundingClientRect(); return {x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height)}; })()`);
      const image = await win.webContents.capturePage(rect);
      const size = image.getSize();
      const bgra = image.toBitmap();
      const rgb = Buffer.alloc(size.width * size.height * 3);
      for (let i = 0, j = 0; i < bgra.length; i += 4) { rgb[j++] = bgra[i + 2]; rgb[j++] = bgra[i + 1]; rgb[j++] = bgra[i]; }
      return { rgb, w: size.width, h: size.height };
    }
    // Tačke su u koordinatama projekta 640x360; preview ih preslikava razmerom okvira.
    const q = (shot, x, y) => colorAt(shot.rgb, shot.w, shot.h, x / W * shot.w, y / H * shot.h);
    const pts = { tl: [160, 90], tr: [480, 90], bl: [160, 270], br: [480, 270] };
    const quad4 = (get, p = pts) => ({ tl: get(...p.tl), tr: get(...p.tr), bl: get(...p.bl), br: get(...p.br) });
    const EXPECT = {
      plain: { tl: 'red', tr: 'green', bl: 'blue', br: 'yellow' },
      flipH: { tl: 'green', tr: 'red', bl: 'yellow', br: 'blue' },
      flipV: { tl: 'blue', tr: 'yellow', bl: 'red', br: 'green' },
      rot180: { tl: 'yellow', tr: 'blue', bl: 'green', br: 'red' }
    };
    // 90 stepeni u smeru kazaljke na satu + skala 50%: slika 180x320 oko centra (320,180)
    const rotPts = { tl: [275, 100], tr: [365, 100], bl: [275, 260], br: [365, 260] };
    const EXPECT_ROT90 = { tl: 'blue', tr: 'red', bl: 'yellow', br: 'green' };

    for (const [name, fields] of [['plain', {}], ['flipH', { flipH: true }], ['flipV', { flipV: true }], ['rot180', { rotation: 180 }]]) {
      const shot = await previewShot(fields);
      check(`preview ${name}`, JSON.stringify(quad4((x, y) => q(shot, x, y))) === JSON.stringify(EXPECT[name]), quad4((x, y) => q(shot, x, y)));
    }
    {
      const shot = await previewShot({ rotation: 90, scaleX: 0.5, scaleY: 0.5 });
      const got = quad4((x, y) => q(shot, x, y), rotPts);
      check('preview rotation 90 is clockwise', JSON.stringify(got) === JSON.stringify(EXPECT_ROT90), got);
    }
    {
      const shot = await previewShot({ cropLeft: 50 });
      const left = [q(shot, 160, 90), q(shot, 160, 270)], right = [q(shot, 480, 90), q(shot, 480, 270)];
      check('preview crop left 50% hides the left half', !left.includes('red') && !left.includes('blue') && right[0] === 'green' && right[1] === 'yellow', { left, right });
    }
    {
      const shot = await previewShot({ scaleX: 0.5, scaleY: 0.5, positionX: 75, positionY: 25 });
      const got = quad4((x, y) => q(shot, x, y), { tl: [400, 45], tr: [560, 45], bl: [400, 135], br: [560, 135] });
      check('preview scale 50% + position (75,25)', JSON.stringify(got) === JSON.stringify(EXPECT.plain), got);
    }

    // ---------- 3) FFmpeg export ----------
    async function ffCase(name, fields, expected, p = pts) {
      const r = await render('ffmpeg', name, [imgClip(name, fields)]);
      if (!r.res.ok) { check(`ffmpeg ${name} renders`, false, r.res); return null; }
      const buf = frameOf(r.out);
      const got = quad4((x, y) => colorAt(buf, W, H, x, y), p);
      check(`ffmpeg ${name}`, JSON.stringify(got) === JSON.stringify(expected), got);
      return r.out;
    }
    await ffCase('plain', {}, EXPECT.plain);
    await ffCase('flipH', { flipH: true }, EXPECT.flipH);
    await ffCase('flipV', { flipV: true }, EXPECT.flipV);
    await ffCase('rot180', { rotation: 180 }, EXPECT.rot180);
    await ffCase('rot90', { rotation: 90, scaleX: 0.5, scaleY: 0.5 }, EXPECT_ROT90, rotPts);
    await ffCase('move', { scaleX: 0.5, scaleY: 0.5, positionX: 75, positionY: 25 }, EXPECT.plain, { tl: [400, 45], tr: [560, 45], bl: [400, 135], br: [560, 135] });

    {
      const r = await render('ffmpeg', 'crop', [imgClip('c', { cropLeft: 50 })]);
      if (r.res.ok) {
        const buf = frameOf(r.out);
        const left = [colorAt(buf, W, H, 160, 90), colorAt(buf, W, H, 160, 270)], right = [colorAt(buf, W, H, 480, 90), colorAt(buf, W, H, 480, 270)];
        check('ffmpeg crop left 50%', left[0] === 'black' && left[1] === 'black' && right[0] === 'green' && right[1] === 'yellow', { left, right });
      } else check('ffmpeg crop renders', false, r.res);
    }
    {
      // Providnost: umanjeni klip na traci 2 mora da pokaže magenta pozadinu sa trake 1
      const clips = [
        { id: 'bg', type: 'color', color: 'magenta', name: 'bg', trackId: 0, start: 0, duration: 1, sourceIn: 0 },
        imgClip('pip', { trackId: 1, scaleX: 0.5, scaleY: 0.5 })
      ];
      const r = await render('ffmpeg', 'pip', clips);
      if (r.res.ok) {
        const buf = frameOf(r.out);
        const got = { outside: colorAt(buf, W, H, 40, 40), outsideCorner: colorAt(buf, W, H, 600, 330), inside: colorAt(buf, W, H, 240, 135) };
        check('ffmpeg picture-in-picture shows the lower track around the clip', got.outside === 'magenta' && got.outsideCorner === 'magenta' && got.inside === 'red', got);
      } else check('ffmpeg pip renders', false, r.res);
    }
    {
      // Crossfade sa transformisanim klipom (xfade traži iste formate piksela)
      const clips = [
        imgClip('x1', { duration: 2, flipH: true }),
        imgClip('x2', { start: 1.5, duration: 2, transition: 'crossfade' })
      ];
      const r = await render('ffmpeg', 'xfade', clips);
      check('ffmpeg crossfade with a transformed clip renders', r.res.ok, r.res);
    }

    {
      // Pravi video (ne slika) sa brzinom, flip-om i fade-om u istom lancu
      const quadVideo = path.join(tmp, 'quad.mp4');
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', '25', '-i', quad, '-t', '2',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', quadVideo]);
      const vclip = { id: 'v', type: 'video', mediaPath: quadVideo, name: 'quad.mp4', trackId: 0, start: 0, duration: 1, sourceIn: 0, speed: 2, flipH: true, fadeIn: 0.1 };
      const r = await render('ffmpeg', 'video', [vclip]);
      if (r.res.ok) {
        const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', r.out]).toString());
        const buf = frameOf(r.out);
        const got = quad4((x, y) => colorAt(buf, W, H, x, y));
        check('ffmpeg video clip: speed 2x + flipH + fade + audio', Math.abs(Number(info.format.duration) - 1) < 0.3 &&
          JSON.stringify(got) === JSON.stringify(EXPECT.flipH) && info.streams.some(x => x.codec_type === 'audio'), { duration: info.format.duration, got });
      } else check('ffmpeg video clip with transform renders', false, r.res);
    }

    // ---------- 4) MLT export: slaže se sa FFmpeg-om ----------
    if (hasMelt()) {
      const cases = [
        ['plain', {}], ['flipH', { flipH: true }], ['flipV', { flipV: true }], ['rot180', { rotation: 180 }],
        ['rot90', { rotation: 90, scaleX: 0.5, scaleY: 0.5 }],
        ['move', { scaleX: 0.5, scaleY: 0.5, positionX: 75, positionY: 25 }]
      ];
      for (const [name, fields] of cases) {
        const m = await render('mlt', name, [imgClip(name, fields)]);
        if (!m.res.ok) { check(`mlt ${name} renders`, false, m.res); continue; }
        const f = path.join(tmp, `ffmpeg-${name}.mp4`);
        const a = gridClasses(frameOf(f), W, H), b = gridClasses(frameOf(m.out), W, H);
        const diff = a.reduce((n, c, i) => n + (c === b[i] ? 0 : 1), 0);
        check(`mlt matches ffmpeg: ${name} (${diff}/48 cells differ)`, diff <= 3, { ffmpeg: a.join(','), mlt: b.join(',') });
      }
      const rej = await render('mlt', 'crop', [imgClip('c', { cropLeft: 20 })]);
      check('mlt refuses crop with a clear message', !rej.res.ok && /crop/.test(rej.res.error) && /FFmpeg/.test(rej.res.error), rej.res);
    } else {
      results.push('SKIP mlt checks (melt is not installed)');
    }
  } catch (e) {
    results.push('FAIL harness :: ' + (e && e.stack || e));
  }

  if (errors.length) results.push('FAIL console errors :: ' + JSON.stringify(errors));
  const report = results.join('\n');
  console.log(report);
  const failed = /^FAIL /m.test(report);
  console.log(failed ? 'TRANSFORM TEST FAILED' : 'TRANSFORM TEST PASSED');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  app.exit(failed ? 1 : 0);
});
