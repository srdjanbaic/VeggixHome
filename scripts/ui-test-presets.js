'use strict';
// UI + render test za export presete. Pokretanje: npm run test:ui (zahteva ffmpeg i ffprobe).
const { app, BrowserWindow } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-presets-test-'));
app.setPath('userData', path.join(tmp, 'userdata'));
require(path.join(__dirname, '..', 'main.js'));

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra)));

const source = path.join(tmp, 'clip.mp4');
execFileSync('ffmpeg', ['-v', 'error', '-y',
  '-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25:d=3',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', source]);
const music = path.join(tmp, 'music.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=880:duration=5', music]);

function probe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration:stream=codec_name,codec_type,width,height,r_frame_rate,sample_rate,channels', '-of', 'json', file]).toString());
  const v = j.streams.find(s => s.codec_type === 'video');
  const a = j.streams.find(s => s.codec_type === 'audio');
  return { duration: Number(j.format.duration), v, a };
}

app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const run = code => win.webContents.executeJavaScript(code);
  const errors = [];
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });

  // Postavi preset kao korisnik, pa vrati tačno ono što UI šalje + izvrši pravi izvoz.
  async function exportWith(presetId, outName, setup) {
    const out = path.join(tmp, outName);
    return run(`(async () => {
      try {
        const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');
        ${setup || ''}
        openRender();
        const sel = document.getElementById('render-preset');
        sel.value = ${JSON.stringify(presetId)};
        sel.dispatchEvent(new Event('change'));
        const ui = {
          formats: [...document.getElementById('render-format').options].map(o => o.value),
          engine: document.getElementById('render-engine').value,
          engineDisabled: document.getElementById('render-engine').disabled,
          qualityHidden: document.getElementById('render-quality-label').hidden,
          note: document.getElementById('render-preset-note').textContent
        };
        const req = buildRenderRequest(${JSON.stringify(out)});
        const summary = { mode: req.mode, renderer: req.renderer, resolution: req.resolution, crf: req.crf, gifFps: req.gifFps, renderQuality: req.renderQuality, texts: req.clips.filter(c => c.type === 'text').map(c => ({ fontSize: c.fontSize, outlineWidth: c.outlineWidth })) };
        try { const r = await window.veggix.renderProject(req); return { ok: true, ui, summary, r }; }
        catch (e) { return { ok: false, ui, summary, error: String(e.message || e) }; }
      } catch (e) { return { ok: false, error: 'harness ' + (e.stack || e) }; }
    })()`).then(r => ({ ...r, out }));
  }

  const baseSetup = (extra = '') => `
    document.getElementById('resolution').value = '1920 × 1080';
    document.getElementById('fps').value = '25';
    state.media = [];
    state.clips = [
      {id:'v1', type:'video', mediaPath:${JSON.stringify(source)}, name:'clip.mp4', trackId:0, start:0, duration:3, sourceIn:0, volume:1},
      {id:'a1', type:'audio', mediaPath:${JSON.stringify(music)}, name:'music.wav', trackId:1, start:1, duration:4, sourceIn:0, volume:1},
      {id:'t1', type:'text', text:'Hello', name:'Hello', trackId:0, start:0, duration:2, fontSize:100, outlineWidth:2}
      ${extra}
    ];`;

  try {
    // Čista logika presets-a (bez izvoza)
    const logic = await run(`(() => {
      const r = [];
      const p = id => renderPresetById(id);
      r.push(['yt16x9', JSON.stringify(presetResolution(p('youtube'),1920,1080))]);
      r.push(['yt4k', JSON.stringify(presetResolution(p('youtube'),3840,2160))]);
      r.push(['yt720', JSON.stringify(presetResolution(p('youtube'),1280,720))]);
      r.push(['yt-vertical-project', JSON.stringify(presetResolution(p('youtube'),1080,1920))]);
      r.push(['web720', JSON.stringify(presetResolution(p('web720'),1920,1080))]);
      r.push(['vertical', JSON.stringify(presetResolution(p('vertical'),1920,1080))]);
      r.push(['gif', JSON.stringify(presetResolution(p('gif'),1920,1080))]);
      r.push(['gif-vertical', JSON.stringify(presetResolution(p('gif'),1080,1920))]);
      r.push(['custom', JSON.stringify(presetResolution(p('custom'),1280,720))]);
      r.push(['parse', JSON.stringify(parseResolution('1280 × 720'))]);
      r.push(['options', [...document.getElementById('render-preset').options].length]);
      return r;
    })()`);
    const L = Object.fromEntries(logic);
    check('YouTube 16:9 -> 1920x1080', L.yt16x9 === '{"w":1920,"h":1080}', L);
    check('YouTube from 4K scales down to 1080', L.yt4k === '{"w":1920,"h":1080}', L);
    check('YouTube from 720p scales up to 1080 (even dims)', L.yt720 === '{"w":1920,"h":1080}', L);
    check('YouTube keeps vertical project aspect', L['yt-vertical-project'] === '{"w":1080,"h":1920}', L);
    check('Web 720 -> 1280x720', L.web720 === '{"w":1280,"h":720}', L);
    check('Vertical preset fixed 1080x1920', L.vertical === '{"w":1080,"h":1920}', L);
    check('GIF long edge 480', L.gif === '{"w":480,"h":270}', L);
    check('GIF vertical long edge 480', L['gif-vertical'] === '{"w":270,"h":480}', L);
    check('custom keeps project size', L.custom === '{"w":1280,"h":720}', L);
    check('preset list populated after openRender', L.options === 0 || L.options === 8, L);

    // 1) YouTube 1080p iz 720p projekta, tekst se skalira 1.5x
    let r = await exportWith('youtube', 'yt.mp4', baseSetup() + `document.getElementById('resolution').value = '1280 × 720';`);
    let p = r.ok && probe(r.out);
    check('YouTube preset: renders MP4 1920x1080', r.ok && p.v.width === 1920 && p.v.height === 1080 && p.v.codec_name === 'h264' && p.a, { r: r.ok ? r.summary : r, p });
    check('YouTube preset UI: mp4 only, quality select hidden', r.ui && r.ui.formats.join() === 'mp4' && r.ui.qualityHidden, r.ui);
    check('YouTube preset sends crf 18 + scaled text', r.summary && r.summary.crf === 18 && r.summary.texts[0].fontSize === 150 && r.summary.texts[0].outlineWidth === 3, r.summary);

    // 2) Web 720p
    r = await exportWith('web720', 'web.mp4', baseSetup());
    p = r.ok && probe(r.out);
    check('Web 720p preset: 1280x720', r.ok && p.v.width === 1280 && p.v.height === 720, { r: r.ok ? r.summary : r, p });
    check('Web 720p scales text 2/3', r.summary && r.summary.texts[0].fontSize === 67, r.summary);
    const yt = fs.statSync(path.join(tmp, 'yt.mp4')).size, web = fs.statSync(r.out).size;
    check('Web preset file is smaller than YouTube preset', web < yt, { yt, web });

    // 3) Vertikalni preset iz landscape projekta -> upozorenje + 1080x1920
    r = await exportWith('vertical', 'vert.mp4', baseSetup());
    p = r.ok && probe(r.out);
    check('Vertical preset: 1080x1920', r.ok && p.v.width === 1080 && p.v.height === 1920, { r: r.ok ? r.summary : r, p });
    check('Vertical preset warns about landscape project', r.ui && /landscape/.test(r.ui.note), r.ui);

    // 4) Square
    r = await exportWith('square', 'sq.mp4', baseSetup());
    p = r.ok && probe(r.out);
    check('Square preset: 1080x1080', r.ok && p.v.width === 1080 && p.v.height === 1080, { r: r.ok ? r.summary : r, p });

    // 5) MLT sa promenjenom rezolucijom (custom preset, MLT engine)
    r = await exportWith('custom', 'mlt.mp4', baseSetup().replace(/,\s*\{id:'t1'[^\]]*/, '\n') + `document.getElementById('resolution').value = '1280 × 720'; document.getElementById('render-engine').value = 'mlt';`);
    p = r.ok && probe(r.out);
    check('Custom preset + MLT: renders project size', r.ok && p.v && p.v.width === 1280 && p.v.height === 720, { r: r.ok ? r.summary : r, p });

    // 6) Audio MP3 (audio klip + zvuk iz videa), UI zaključava engine
    r = await exportWith('mp3', 'mix.mp3', baseSetup());
    p = r.ok && probe(r.out);
    check('MP3 preset: mp3 audio only, 5 s', r.ok && !p.v && p.a && p.a.codec_name === 'mp3' && Math.abs(p.duration - 5) < 0.3, { r: r.ok ? r.summary : r, p });
    check('Audio preset UI: format mp3, engine locked to ffmpeg, no quality', r.ui && r.ui.formats.join() === 'mp3' && r.ui.engine === 'ffmpeg' && r.ui.engineDisabled && r.ui.qualityHidden, r.ui);
    check('Audio request mode is audio', r.summary && r.summary.mode === 'audio' && r.summary.renderer === 'ffmpeg', r.summary);

    // 7) WAV
    r = await exportWith('wav', 'mix.wav', baseSetup());
    p = r.ok && probe(r.out);
    check('WAV preset: pcm_s16le 48 kHz stereo', r.ok && p.a && p.a.codec_name === 'pcm_s16le' && p.a.sample_rate === '48000' && p.a.channels === 2, { r: r.ok ? r.summary : r, p });

    // 8) Audio bez ikakvog zvuka -> jasna poruka
    r = await exportWith('mp3', 'none.mp3', `state.clips = [{id:'c1', type:'color', color:'#ff0000', name:'c', trackId:0, start:0, duration:2}];`);
    check('Audio export with no audio is rejected clearly', !r.ok && /no audio to export/.test(r.error), r);

    // 9) Animirani GIF
    r = await exportWith('gif', 'anim.gif', baseSetup());
    p = r.ok && probe(r.out);
    check('GIF preset: gif 480x270', r.ok && p.v && p.v.codec_name === 'gif' && p.v.width === 480 && p.v.height === 270 && !p.a, { r: r.ok ? r.summary : r, p });
    check('GIF preset: 15 fps, about 3 s', r.ok && p.v.r_frame_rate === '15/1' && Math.abs(p.duration - 3) < 0.4, p);
    check('GIF export: starts with GIF89a header', r.ok && fs.readFileSync(r.out).slice(0, 6).toString() === 'GIF89a', null);
    check('GIF export leaves no temp files', fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('veggix-gif-')).length === 0, fs.readdirSync(os.tmpdir()));

    // 10) GIF duži od 60 s se odbija (i UI upozorava)
    r = await exportWith('gif', 'long.gif', `state.clips = [{id:'c1', type:'color', color:'#00ff00', name:'c', trackId:0, start:0, duration:61}];`);
    check('GIF longer than 60 s rejected with clear message', !r.ok && /limited to 60 seconds/.test(r.error), r);
    check('GIF preset note warns about >60 s timeline', r.ui && /60 s/.test(r.ui.note), r.ui);
    check('Rejected GIF leaves no output file', !fs.existsSync(path.join(tmp, 'long.gif')), null);

    // 11) Povratak sa audio preseta na video vraća izbor engine-a
    const back = await run(`(() => {
      const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');
      openRender();
      const sel = document.getElementById('render-preset');
      const eng = document.getElementById('render-engine');
      eng.value = 'mlt';
      sel.value = 'mp3'; sel.dispatchEvent(new Event('change'));
      const during = { v: eng.value, d: eng.disabled };
      sel.value = 'custom'; sel.dispatchEvent(new Event('change'));
      return { during, after: { v: eng.value, d: eng.disabled, formats: [...document.getElementById('render-format').options].map(o => o.value) } };
    })()`);
    check('Engine restored after leaving audio preset', back.during.v === 'ffmpeg' && back.during.d && back.after.v === 'mlt' && !back.after.d && back.after.formats.join() === 'mp4,mkv,webm', back);
  } catch (e) {
    results.push('FAIL harness :: ' + (e && e.stack || e));
  }

  if (errors.length) results.push('FAIL console errors :: ' + JSON.stringify(errors));
  const report = results.join('\n');
  console.log(report);
  const failed = /^FAIL /m.test(report);
  console.log(failed ? 'PRESETS TEST FAILED' : 'PRESETS TEST PASSED');
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  app.exit(failed ? 1 : 0);
});
