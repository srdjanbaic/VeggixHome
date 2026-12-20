'use strict';
// Test keyframe-ova za tekst: Inspector, Ctrl+D iz polja za tekst, pregled, FFmpeg i MLT export.
// Pokretanje: npm run test:ui   (zahteva ffmpeg; MLT provere se preskaču ako melt nije instaliran)
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-textkf-test-'));
app.setPath('userData', path.join(tmp, 'userdata'));
require(path.join(__dirname, '..', 'main.js'));

const W = 640, H = 360;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra)));
// qtext dobija svojstvo "opacity" tek u novijim MLT verzijama (npr. Ubuntu 22.04 sa melt 7.4 ga nema);
// bez njega ni fade-ovi teksta ne rade, pa se provera providnosti preskače.
function mltTextHasOpacity() {
  try { return /identifier:\s*opacity/.test(execFileSync('melt', ['-query', 'filter=qtext'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return false; }
}
function hasMelt() { try { execFileSync('melt', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } }

function frameOf(video, seconds) {
  return execFileSync('ffmpeg', ['-v', 'error', '-nostdin', '-ss', String(seconds), '-i', video, '-frames:v', '1',
    '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 64 * 1024 * 1024 });
}
// Težište svetlih piksela (x u % širine) i ukupna svetlina.
function stats(buf) {
  let sum = 0, sx = 0, n = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] > 100) { sx += (i % W); n++; }
    sum += buf[i];
  }
  return { x: n ? sx / n / W * 100 : null, bright: sum / buf.length, n };
}

const TRACKS = [{ id: 0, name: 'V1', type: 'video' }, { id: 1, name: 'T1', type: 'text' }];
const bg = { id: 'bg', type: 'color', color: 'black', name: 'Black', trackId: 0, start: 0, duration: 4, sourceIn: 0 };
const title = (extra = {}) => ({
  id: 't1', type: 'text', name: 'Title', trackId: 1, start: 0, duration: 4, sourceIn: 0, text: 'HELLO', fontFamily: 'DejaVu Sans',
  fontSize: 64, fontColor: '#ffffff', textAlign: 'center', textX: 50, textY: 50, bold: true, outlineWidth: 0, ...extra
});

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const run = code => win.webContents.executeJavaScript(code);
  const errors = [];
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });

  async function render(renderer, name, clips) {
    const out = path.join(tmp, `${renderer}-${name}.mp4`);
    const res = await run(`(async () => {
      try {
        await window.veggix.renderProject({
          outputPath: ${JSON.stringify(out)}, renderer: ${JSON.stringify(renderer)}, renderQuality: 'balanced',
          projectName: 't', clips: ${JSON.stringify(clips)}, tracks: ${JSON.stringify(TRACKS)}, fps: 25, resolution: '${W} × ${H}'
        });
        return { ok: true };
      } catch (e) { return { ok: false, error: String(e.message || e) }; }
    })()`);
    return { out, res };
  }

  try {
    // ---------- 1) Inspector, Ctrl+D, pregled ----------
    const ui = await run(`(async () => {
      const out = [];
      const ok = (n, c, x) => out.push((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + JSON.stringify(x)));
      const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');
      state.clips = []; state.history = []; state.playhead = 0;
      addTextClip();
      const c = state.clips[0];
      setSelection([c.id]);
      const props = [...document.querySelectorAll('#kf-property option')].map(o => o.value);
      ok('text clips offer position and opacity keyframes', JSON.stringify(props) === JSON.stringify(['positionX', 'positionY', 'opacity']), props);
      const sel = document.getElementById('kf-property');
      const add = (prop, t, v) => {
        sel.value = prop; sel.dispatchEvent(new Event('change'));
        seek(t); document.getElementById('kf-value').value = String(v); document.getElementById('kf-add').click();
      };
      add('positionX', 0, 10);
      add('positionX', 2, 90);
      ok('two position keyframes stored', c.keyframes.filter(k => k.property === 'positionX').length === 2, c.keyframes);
      seek(1); previewAtPlayhead();
      const item = document.querySelector('.veggix-title-item');
      ok('preview moves the title (50% at 1 s)', item && Math.abs(parseFloat(item.style.left) - 50) < 0.5, item && item.style.left);
      seek(0); previewAtPlayhead();
      ok('preview at 0 s', Math.abs(parseFloat(document.querySelector('.veggix-title-item').style.left) - 10) < 0.5);
      // Next / Previous / Remove rade i za tekst
      seek(0); document.getElementById('kf-property').value = 'positionX';
      document.getElementById('kf-next').click();
      ok('Next jumps to the next keyframe', Math.abs(state.playhead - 2) < 0.02, state.playhead);
      document.getElementById('kf-remove').click();
      ok('Remove deletes the selected keyframe', c.keyframes.filter(k => k.property === 'positionX').length === 1, c.keyframes);

      // Ctrl+D dok je fokus u polju za tekst
      const area = document.getElementById('p-text');
      area.focus();
      const before = state.clips.length;
      area.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true, cancelable: true }));
      ok('Ctrl+D duplicates the clip from the text field', state.clips.length === before + 1, state.clips.length);
      ok('the copy keeps the keyframes', state.clips[state.clips.length - 1].keyframes.length === c.keyframes.length);
      return out.join('\\n');
    })()`);
    results.push(ui);

    // ---------- 2) Export: pozicija ----------
    const posKeys = [
      { property: 'positionX', time: 0, value: 15 }, { property: 'positionX', time: 3, value: 85 }
    ];
    const engines = ['ffmpeg'].concat(hasMelt() ? ['mlt'] : []);
    for (const engine of engines) {
      const r = await render(engine, 'pos', [bg, title({ keyframes: posKeys })]);
      if (!r.res.ok) { check(`${engine} renders text with position keyframes`, false, r.res); continue; }
      const a = stats(frameOf(r.out, 0.1)), b = stats(frameOf(r.out, 2.9));
      check(`${engine}: text starts on the left`, a.x !== null && a.x < 35, a);
      check(`${engine}: text ends on the right`, b.x !== null && b.x > 65, b);
      const flat = await render(engine, 'flat', [bg, title()]);
      const f = stats(frameOf(flat.out, 0.1)), g = stats(frameOf(flat.out, 2.9));
      check(`${engine}: without keyframes the text stays centered`, Math.abs(f.x - 50) < 5 && Math.abs(g.x - 50) < 5, [f, g]);
    }
    // ---------- 3) Export: providnost ----------
    const opKeys = [
      { property: 'opacity', time: 0, value: 0 }, { property: 'opacity', time: 1, value: 1 }
    ];
    for (const engine of engines) {
      if (engine === 'mlt' && !mltTextHasOpacity()) { results.push('SKIP mlt: this MLT version has no qtext opacity, text fades and opacity keyframes are not rendered'); continue; }
      const r = await render(engine, 'op', [bg, title({ keyframes: opKeys })]);
      if (!r.res.ok) { check(`${engine} renders text with opacity keyframes`, false, r.res); continue; }
      const a = stats(frameOf(r.out, 0.04)), b = stats(frameOf(r.out, 2));
      check(`${engine}: text is invisible at the start and visible later`, a.bright < b.bright * 0.25 && b.bright > 2, { a, b });
    }
    check('no console errors', errors.length === 0, errors.slice(0, 3));
  } catch (e) {
    check('test run', false, String(e.stack || e));
  }
  console.log(results.join('\n'));
  const failed = results.join('\n').split('\n').some(l => l.startsWith('FAIL'));
  console.log(failed ? 'TEXT KEYFRAMES UI TEST: FAIL' : 'TEXT KEYFRAMES UI TEST: PASS');
  fs.rmSync(tmp, { recursive: true, force: true });
  app.exit(failed ? 1 : 0);
});
