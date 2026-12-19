'use strict';
// UI + render test za brzinu klipa i reverse. Pokretanje: npm run test:ui (zahteva ffmpeg i ffprobe).
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-speed-test-'));
app.setPath('userData', path.join(tmp, 'userdata'));
require(path.join(__dirname, '..', 'main.js'));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra)));

// Izvorni video: 4 s, svetlina raste od crne do bele (da se vidi smer), uz ton.
const source = path.join(tmp, 'ramp.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=c=white:s=320x240:r=25:d=4,fade=t=in:d=4:color=black',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source]);

function probe(file) {
  const out = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file]).toString());
  return { duration: Number(out.format.duration), hasAudio: out.streams.some(s => s.codec_type === 'audio'), hasVideo: out.streams.some(s => s.codec_type === 'video') };
}
function brightness(file, seekFromEnd) {
  const args = ['-v', 'error', '-nostdin'];
  if (seekFromEnd) args.push('-sseof', '-0.2');
  args.push('-i', file, '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-');
  return execFileSync('ffmpeg', args)[0];
}

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const run = code => win.webContents.executeJavaScript(code);
  const errors = [];
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });

  try {
    // ---------- 1) Logika u prozoru (preview, Inspector, trim, split) ----------
    const uiReport = await run(`(async () => {
      const out = [];
      const ok = (n, c, x) => out.push((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' :: ' + JSON.stringify(x)));
      Element.prototype.setPointerCapture = function(){};
      const ev = (t, o) => new PointerEvent(t, Object.assign({bubbles:true,cancelable:true,button:0,pointerId:1}, o));
      const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');
      state.media = [{path:${JSON.stringify(source)}, name:'ramp.mp4', type:'video', duration:4, url:'file://${source}'}];
      state.clips = []; state.history = [];
      addClip(state.media[0], 0, 0);
      let c = state.clips[0];
      ok('default duration is source length', Math.abs(c.duration-4)<1e-6, c.duration);

      // Brzina 2x preko Inspector-a skraćuje klip na pola
      setSelection([c.id]);
      const sp = document.getElementById('p-speed');
      ok('speed input visible for video', !!sp);
      sp.value = '2'; sp.dispatchEvent(new Event('change'));
      ok('speed 2 stored', c.speed===2, c.speed);
      ok('duration halves at 2x', Math.abs(c.duration-2)<1e-6, c.duration);
      sp.value = '0.5'; document.getElementById('p-speed').dispatchEvent(new Event('change'));
      sp.value = '0.5'; { const s2=document.getElementById('p-speed'); s2.value='0.5'; s2.dispatchEvent(new Event('change')); }
      ok('speed 0.5 doubles source-equal duration (4/0.5=8)', Math.abs(c.duration-8)<1e-6 && c.speed===0.5, {d:c.duration,s:c.speed});
      { const s3=document.getElementById('p-speed'); s3.value='99'; s3.dispatchEvent(new Event('change')); }
      ok('speed is clamped to 4x', c.speed===4, c.speed);
      { const s4=document.getElementById('p-speed'); s4.value='2'; s4.dispatchEvent(new Event('change')); }
      ok('back to 2x gives 2 s clip', c.speed===2 && Math.abs(c.duration-2)<1e-6, {s:c.speed,d:c.duration});
      ok('timeline label shows 2×', /2×/.test(document.querySelector('.clip small').textContent), document.querySelector('.clip small').textContent);

      // Pozicija u izvornom fajlu
      c.start = 0; c.sourceIn = 1;
      ok('source time at 0.5 s (speed 2)', Math.abs(clipSrcTime(c,0.5)-2)<1e-6, clipSrcTime(c,0.5));
      c.reverse = true; c.sourceIn = 0;
      ok('reverse source time at start', Math.abs(clipSrcTime(c,0)-4)<1e-6, clipSrcTime(c,0));
      ok('reverse source time at end', Math.abs(clipSrcTime(c,2)-0)<1e-6, clipSrcTime(c,2));
      ok('reverse source time midway', Math.abs(clipSrcTime(c,1)-2)<1e-6, clipSrcTime(c,1));
      c.reverse = false;

      // Split sa brzinom (c: start 0, dur 2, speed 2, sourceIn 0)
      state.playhead = 1; setSelection([c.id]); split();
      let [left, right] = state.clips.slice().sort((a,b)=>a.start-b.start);
      ok('split at speed 2: left', Math.abs(left.duration-1)<1e-6 && left.sourceIn===0, left);
      ok('split at speed 2: right sourceIn advances by 2', Math.abs(right.sourceIn-2)<1e-6 && Math.abs(right.duration-1)<1e-6, right);
      undo();
      c = state.clips[0];
      ok('undo split', state.clips.length===1 && c.duration===2);

      // Split reverse-ovanog klipa: levi deo svira KRAJ izvora
      c.reverse = true; state.playhead = 1; setSelection([c.id]); split();
      [left, right] = state.clips.slice().sort((a,b)=>a.start-b.start);
      ok('split reversed: left plays later source part', Math.abs(left.sourceIn-2)<1e-6 && Math.abs(right.sourceIn-0)<1e-6, {l:left.sourceIn,r:right.sourceIn});
      undo();
      c = state.clips[0]; c.reverse = false;

      // Trim leve ivice na klipu sa brzinom 2x: pomeranje za 1 s pomera sourceIn za 2 s
      render();
      const el = document.querySelector('.clip[data-id="'+c.id+'"]');
      const handle = el.querySelector('.trim-handle[data-edge="left"]');
      handle.dispatchEvent(ev('pointerdown',{clientX:200}));
      handle.dispatchEvent(ev('pointermove',{clientX:200+state.zoom*0.5}));
      handle.dispatchEvent(ev('pointerup',{clientX:200+state.zoom*0.5}));
      ok('left trim at 2x moves sourceIn by shift*2', Math.abs(c.sourceIn-c.start*0 - (c.start*2))<0.2 && c.sourceIn>0.5, {in:c.sourceIn,start:c.start,dur:c.duration});
      undo();
      c = state.clips[0];

      // Projekat se snima sa brzinom i reverse-om i prolazi migraciju
      c.speed = 1.5; c.reverse = true;
      const copy = JSON.parse(JSON.stringify(state.clips[0]));
      ok('speed/reverse survive JSON clone (copy/paste, duplicate)', copy.speed===1.5 && copy.reverse===true);
      return out.join('\\n');
    })()`);
    results.push(uiReport);

    // ---------- 2) Pravi FFmpeg export ----------
    const baseClip = { type: 'video', mediaPath: source, name: 'ramp.mp4', trackId: 0, start: 0, sourceIn: 0, volume: 1 };
    async function render(name, clips) {
      const out = path.join(tmp, name + '.mp4');
      const res = await run(`(async () => {
        try {
          const r = await window.veggix.renderProject({
            outputPath: ${JSON.stringify(out)}, renderer: 'ffmpeg', renderQuality: document.getElementById('render-quality').value,
            projectName: 't', clips: ${JSON.stringify(clips)},
            tracks: [{id:0,name:'V1',type:'video'},{id:1,name:'A1',type:'audio'}], fps: 25, resolution: '320 × 240'
          });
          return {ok: true};
        } catch (e) { return {ok: false, error: String(e.message || e)}; }
      })()`);
      return { out, res };
    }

    // normalno: 4 s, svetlina raste
    let r = await render('normal', [{ ...baseClip, id: 'n', duration: 4 }]);
    let p = r.res.ok && probe(r.out);
    check('normal render ok', r.res.ok && Math.abs(p.duration - 4) < 0.25 && p.hasAudio, { r: r.res, p });
    if (r.res.ok) check('normal: dark at start, bright at end', brightness(r.out) < 60 && brightness(r.out, true) > 190, [brightness(r.out), brightness(r.out, true)]);

    // 2x: 4 s izvora u 2 s
    r = await render('fast', [{ ...baseClip, id: 'f', duration: 2, speed: 2 }]);
    p = r.res.ok && probe(r.out);
    check('2x speed: 4 s of source becomes 2 s', r.res.ok && Math.abs(p.duration - 2) < 0.25 && p.hasAudio, { r: r.res, p });
    if (r.res.ok) check('2x speed still plays the whole ramp', brightness(r.out) < 60 && brightness(r.out, true) > 150, [brightness(r.out), brightness(r.out, true)]);

    // 0.5x: 2 s izvora u 4 s
    r = await render('slow', [{ ...baseClip, id: 's', duration: 4, speed: 0.5 }]);
    p = r.res.ok && probe(r.out);
    check('0.5x speed: 2 s of source becomes 4 s', r.res.ok && Math.abs(p.duration - 4) < 0.3 && p.hasAudio, { r: r.res, p });

    // 0.25x: lanac atempo filtera
    r = await render('slowest', [{ ...baseClip, id: 'ss', duration: 4, speed: 0.25, sourceIn: 0 }]);
    p = r.res.ok && probe(r.out);
    check('0.25x speed renders (atempo chain)', r.res.ok && Math.abs(p.duration - 4) < 0.3 && p.hasAudio, { r: r.res, p });

    // reverse: svetlina opada
    r = await render('reverse', [{ ...baseClip, id: 'r', duration: 4, reverse: true }]);
    p = r.res.ok && probe(r.out);
    check('reverse render ok', r.res.ok && Math.abs(p.duration - 4) < 0.25 && p.hasAudio, { r: r.res, p });
    if (r.res.ok) check('reverse: bright at start, dark at end', brightness(r.out) > 190 && brightness(r.out, true) < 60, [brightness(r.out), brightness(r.out, true)]);

    // reverse + brzina
    r = await render('reverse2x', [{ ...baseClip, id: 'r2', duration: 2, reverse: true, speed: 2 }]);
    p = r.res.ok && probe(r.out);
    check('reverse + 2x', r.res.ok && Math.abs(p.duration - 2) < 0.25, { r: r.res, p });
    if (r.res.ok) check('reverse + 2x runs bright to dark', brightness(r.out) > 150 && brightness(r.out, true) < 60, [brightness(r.out), brightness(r.out, true)]);

    // sourceIn + brzina: počinje od sredine izvora (2 s) i traje 1 s pri 2x → izvor 2–4 s
    r = await render('offset', [{ ...baseClip, id: 'o', duration: 1, speed: 2, sourceIn: 2 }]);
    p = r.res.ok && probe(r.out);
    check('sourceIn + speed renders 1 s', r.res.ok && Math.abs(p.duration - 1) < 0.25, { r: r.res, p });
    if (r.res.ok) check('sourceIn 2 s starts at mid-brightness', Math.abs(brightness(r.out) - 128) < 50, brightness(r.out));

    // predugačak reverse se odbija s jasnom porukom
    r = await render('toolong', [{ ...baseClip, id: 'tl', duration: 12, reverse: true }]);
    check('reverse longer than 10 s is rejected with a clear message', !r.res.ok && /limited to 10 s/.test(r.res.error), r.res);
  } catch (e) {
    results.push('FAIL harness :: ' + (e && e.stack || e));
  }

  if (errors.length) results.push('FAIL console errors :: ' + JSON.stringify(errors));
  const report = results.join('\n');
  console.log(report);
  const failed = /^FAIL /m.test(report);
  console.log(failed ? 'SPEED TEST FAILED' : 'SPEED TEST PASSED');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  app.exit(failed ? 1 : 0);
});
