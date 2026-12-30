'use strict';
// UI smoke test: pokreće pravi Electron prozor i simulira rad sa timeline-om.
// Pokretanje: npm run test:ui   (na serveru bez ekrana: xvfb-run -a npm run test:ui)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'veggix-ui-test-')));
require(path.join(__dirname, '..', 'main.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errors = [];
app.whenReady().then(async () => {
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.on('console-message', event => { if (event.level === 'error') errors.push(event.message); });
  const code = `(async () => {
    const out = [];
    const ok = (name, cond, extra) => out.push((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(extra)));
    Element.prototype.setPointerCapture = function(){};
    const ev = (type, o) => new PointerEvent(type, Object.assign({bubbles:true, cancelable:true, button:0, pointerId:1}, o));
    const modal = document.querySelector('.modal:not(.hidden)'); if (modal) modal.classList.add('hidden');

    state.media = [{path:'/test/clip.mp4', name:'land.mp4', type:'video', duration:4, url:'file:///test/clip.mp4'}];
    state.clips = []; state.history = [];
    const m = state.media[0];
    addClip(m,0,0); addClip(m,0,5); addClip(m,1,2); addClip(m,1,12);
    const [A,B,C,E] = state.clips;
    ok('4 clips created', state.clips.length===4, state.clips.length);
    const ids = () => selIds().slice().sort();
    const same = (x,y) => JSON.stringify(x)===JSON.stringify(y);

    // 1) selection model
    setSelection([A.id,B.id]);
    ok('multi select 2', selIds().length===2);
    ok('DOM has 2 selected', document.querySelectorAll('.clip.selected').length===2, document.querySelectorAll('.clip.selected').length);
    ok('label says 2 clips', document.querySelector('#selection-label').textContent==='2 clips selected', document.querySelector('#selection-label').textContent);

    // 2) ctrl-click toggles
    const el = id => document.querySelector('.clip[data-id="'+id+'"]');
    el(C.id).dispatchEvent(ev('pointerdown',{ctrlKey:true}));
    ok('ctrl-click adds', selIds().length===3);
    el(C.id).dispatchEvent(ev('pointerdown',{ctrlKey:true}));
    ok('ctrl-click removes', selIds().length===2 && !selIds().includes(C.id));

    // 3) group drag
    setSelection([A.id,B.id]);
    const a0=A.start,b0=B.start;
    el(A.id).dispatchEvent(ev('pointerdown',{clientX:100,clientY:100}));
    el(A.id).dispatchEvent(ev('pointermove',{clientX:100+state.zoom*1.5,clientY:100}));
    el(A.id).dispatchEvent(ev('pointerup',{clientX:100+state.zoom*1.5,clientY:100}));
    ok('group moved right by same delta', Math.abs((B.start-A.start)-(b0-a0))<1e-6 && A.start>a0+1, {a:A.start,b:B.start});
    ok('group drag keeps selection', selIds().length===2);
    ok('group drag is one undo step', state.history.length>=1);
    // clamp at 0
    el(A.id).dispatchEvent(ev('pointerdown',{clientX:500,clientY:100}));
    el(A.id).dispatchEvent(ev('pointermove',{clientX:500-state.zoom*100,clientY:100}));
    el(A.id).dispatchEvent(ev('pointerup',{clientX:500-state.zoom*100,clientY:100}));
    ok('group clamps at 0, spacing kept', A.start>=0 && A.start<0.001 && Math.abs((B.start-A.start)-(b0-a0))<1e-6, {a:A.start,b:B.start});

    // 4) click on a member of multi-selection without moving collapses to single
    el(B.id).dispatchEvent(ev('pointerdown',{clientX:300,clientY:100}));
    el(B.id).dispatchEvent(ev('pointerup',{clientX:300,clientY:100}));
    ok('plain click collapses to single', same(ids(),[B.id]), ids());

    // 5) rubber band over track 0 only
    const lanes = [...document.querySelectorAll('.track-lane')];
    const rA = el(A.id).getBoundingClientRect(), rB = el(B.id).getBoundingClientRect(), rC = el(C.id).getBoundingClientRect(), lane0 = lanes[0].getBoundingClientRect();
    ok('lane element present', lanes.length>=2);
    lanes[0].dispatchEvent(ev('pointerdown',{clientX:Math.max(1,rA.left-2),clientY:lane0.bottom-2}));
    document.dispatchEvent(ev('pointermove',{clientX:rB.right+5,clientY:lane0.top+2}));
    ok('rubber-band box visible', !!document.querySelector('.rubber-band'));
    document.dispatchEvent(ev('pointerup',{clientX:rB.right+5,clientY:lane0.top+2}));
    ok('rubber-band selects track-0 clips only', same(ids(),[A.id,B.id].sort()), ids());
    ok('rubber-band removed', !document.querySelector('.rubber-band'));
    // click on empty lane clears
    lanes[0].dispatchEvent(ev('pointerdown',{clientX:lane0.right-3,clientY:lane0.top+3}));
    document.dispatchEvent(ev('pointerup',{clientX:lane0.right-3,clientY:lane0.top+3}));
    ok('empty click clears selection', selIds().length===0, ids());

    // 6) copy / paste
    state.clips.forEach(c=>{}); 
    const before = state.clips.length;
    setSelection([A.id,B.id]);
    ok('copy', copySelected()===true);
    state.playhead = 30;
    pasteClips();
    ok('paste adds 2 clips', state.clips.length===before+2, state.clips.length);
    const pasted = selClips().sort((x,y)=>x.start-y.start);
    ok('pasted selection is 2 new clips', pasted.length===2 && !pasted.some(c=>c.id===A.id||c.id===B.id));
    ok('paste at playhead with offsets', Math.abs(pasted[0].start-30)<1e-6 && Math.abs((pasted[1].start-pasted[0].start)-(B.start-A.start))<1e-6, pasted.map(c=>c.start));
    ok('paste keeps track', pasted[0].trackId===A.trackId);
    undo();
    ok('undo paste', state.clips.length===before, state.clips.length);

    // 7) cut / paste
    setSelection([C.id]); cutSelected();
    ok('cut removes clip', !state.clips.some(c=>c.id===C.id));
    state.playhead = 40; pasteClips();
    const pc = selClips()[0];
    ok('cut clip pasted on same track at playhead', pc && pc.trackId===1 && Math.abs(pc.start-40)<1e-6, pc);
    undo(); undo();
    ok('undo cut+paste restores C', state.clips.some(c=>c.id===C.id) && state.clips.length===before, state.clips.length);

    // 8) ripple delete multi (A 0-4, B 5-9 on track 0; E starts at 12)
    const Cc = state.clips.find(c=>c.id===C.id), Ee = state.clips.find(c=>c.id===E.id), Aa=state.clips.find(c=>c.id===A.id), Bb=state.clips.find(c=>c.id===B.id);
    Aa.start=0; Bb.start=5; Cc.start=2; Ee.start=12;
    setSelection([A.id,B.id]); rippleDelete();
    const E2 = state.clips.find(c=>c.id===E.id);
    ok('ripple multi removes both', !state.clips.some(c=>c.id===A.id||c.id===B.id));
    ok('ripple multi shifts later clip by 8', Math.abs(E2.start-4)<1e-6, E2.start);
    undo();

    // 9) split multi at playhead 3 (A 0-4 and C 2-6)
    state.clips.find(c=>c.id===A.id).start=0; state.clips.find(c=>c.id===C.id).start=2;
    state.playhead=3; setSelection([A.id,C.id]); const n0=state.clips.length; split();
    ok('split multi adds 2 clips', state.clips.length===n0+2, state.clips.length);
    ok('selection becomes the 2 right halves', selIds().length===2 && !selIds().includes(A.id));
    undo();

    // 9b) split touches only the selected clip, even if another clip is under the playhead
    state.playhead=3; setSelection([A.id]); const n0b=state.clips.length; split();
    ok('split single adds 1 clip', state.clips.length===n0b+1, state.clips.length);
    ok('unselected clip under the playhead is not split', state.clips.filter(c=>c.mediaPath===C.mediaPath&&c.start>=2&&c.start<6).length>=1 && state.clips.find(c=>c.id===C.id).duration===C.duration);
    undo();
    setSelection([]); const n0c=state.clips.length; split();
    ok('split with no selection does nothing', state.clips.length===n0c, state.clips.length);

    // 9c) magnetic snapping stays exact at any zoom: the end of one clip meets the start of the next
    {
      const z0=state.zoom, other=state.clips.find(c=>c.id===C.id), edge=other.start+other.duration;
      for(const z of [25,100,400,2000]){
        state.zoom=z; const lock=createSnapLock(A.id);
        const near=lock.snap(edge+0.45/frameRate(),[0],false).time;
        ok('snap meets the clip edge exactly at zoom '+z, Math.abs(near-edge)<1e-9, near+' vs '+edge);
      }
      state.zoom=2000;
      const f=createSnapLock(A.id).snap(1.013,[0],false).time;
      ok('zoomed in, free positions are whole frames', Math.abs(f*frameRate()-Math.round(f*frameRate()))<1e-9, f);
      state.zoom=z0;
    }

    // 10) duplicate multi
    const n1=state.clips.length; setSelection([A.id,B.id]); duplicateSelected();
    const dup = selClips().sort((x,y)=>x.start-y.start);
    ok('duplicate multi', state.clips.length===n1+2 && dup.length===2 && Math.abs(dup[0].start-9)<1e-6 && Math.abs(dup[1].start-14)<1e-6, dup.map(c=>c.start));
    undo();

    // 11) delete multi + undo
    const n2=state.clips.length; setSelection([A.id,B.id,C.id]); deleteSelected();
    ok('delete multi', state.clips.length===n2-3 && selIds().length===0);
    undo();
    ok('undo delete multi', state.clips.length===n2);

    // 12) keyboard
    const key = (k,o) => document.dispatchEvent(new KeyboardEvent('keydown',Object.assign({key:k,bubbles:true,cancelable:true},o)));
    key('a',{ctrlKey:true});
    ok('Ctrl+A selects all', selIds().length===state.clips.length, selIds().length);
    key('Escape');
    ok('Escape clears', selIds().length===0);
    setSelection([A.id]); const n3=state.clips.length; state.playhead=2; key('s',{ctrlKey:true});
    ok('Ctrl+S does not split', state.clips.length===n3, state.clips.length);

    // 13) single-select regressions
    setSelection([B.id]); ok('single select primary', state.selected===B.id && selIds().length===1);
    return out.join('\\n');
  })()`;
  let failed = false;
  try {
    const report = await win.webContents.executeJavaScript(code);
    console.log(report);
    failed = /^FAIL /m.test(report);
  } catch (e) {
    console.log('HARNESS_ERROR', e && e.stack || e);
    failed = true;
  }
  if (errors.length) { console.log('CONSOLE_ERRORS', JSON.stringify(errors)); failed = true; }
  console.log(failed ? 'UI TEST FAILED' : 'UI TEST PASSED');
  app.exit(failed ? 1 : 0);
});
