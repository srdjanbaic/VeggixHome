const $=s=>document.querySelector(s);
const state={media:[],clips:[],tracks:[{id:0,name:'VIDEO 1',type:'video'},{id:1,name:'VIDEO 2',type:'video'},{id:2,name:'AUDIO 1',type:'audio'},{id:3,name:'AUDIO 2',type:'audio'}],selected:null,playhead:0,zoom:100,playing:false,history:[],future:[],markers:[],projectName:'Untitled project',fps:25};
const pxPerSec=()=>state.zoom;
const fmt=t=>{t=Math.max(0,t||0);let h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=Math.floor(t%60),f=Math.floor((t%1)*state.fps);return [h,m,s,f].map(n=>String(n).padStart(2,'0')).join(':')};
const duration=()=>Math.max(0,...state.clips.map(c=>c.start+c.duration));
const timelineEnd=()=>Math.max(0,duration());
function snapshot(){state.history.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));if(state.history.length>60)state.history.shift();state.future=[]}
function restore(raw){const d=JSON.parse(raw);state.clips=d.clips;state.media=d.media;state.tracks=d.tracks;state.markers=d.markers||state.markers;state.selected=null;render()}
function msg(s){$('#footer-message').textContent=s}
function kind(m){let e=m.name.split('.').pop().toLowerCase();return ['mp4','mkv','mov','webm','avi'].includes(e)?'video':['mp3','wav','ogg','flac','m4a','aac'].includes(e)?'audio':'image'}
async function importMedia(){let arr=await window.veggix.openMedia();if(!arr.length)return;snapshot();for(const m of arr){if(state.media.some(x=>x.path===m.path))continue;let k=kind(m),meta=await window.veggix.probeMedia(m.path);state.media.push({...m,type:k,duration:meta?.format?.duration?Number(meta.format.duration):k==='image'?5:30,meta});}render();msg(`Imported ${arr.length} media file(s)`)}
function addColor(){
 const m={
  path:'color:black:'+crypto.randomUUID(),
  name:'Black Color',
  type:'color',
  duration:5,
  color:'black'
 };
 snapshot();
 state.media.push(m);
 renderMedia();
 msg('Added Black Color · 5 seconds');
}
function addClip(m,trackId,start=state.playhead){snapshot();let track=state.tracks.find(t=>t.id===trackId);state.clips.push({id:crypto.randomUUID(),mediaPath:m.path,name:m.name,type:m.type,color:m.color||null,trackId,start:snapTime(Math.max(0,start),0.12),duration:m.duration||5,sourceIn:0,volume:1,brightness:0,contrast:1,saturation:1,blur:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none'});state.selected=state.clips.at(-1).id;render()}
function renderMedia(){let q=$('#media-search').value.toLowerCase(),f=$('#media-filter').value;let list=state.media.filter(m=>(m.name.toLowerCase().includes(q))&&(f==='all'||m.type===f));$('#media-list').innerHTML=list.length?list.map(m=>`<div class="media-item" draggable="true" data-path="${esc(m.path)}"><div class="media-icon">${m.type==='video'?'▶':m.type==='audio'?'♫':m.type==='color'?'■':'▧'}</div><div style="min-width:0"><div class="media-name">${esc(m.name)}</div><div class="media-meta">${m.type.toUpperCase()} · ${m.duration.toFixed(1)}s</div></div></div>`).join(''):'<div class="empty">No matching media.</div>';$('#media-count').textContent=`${state.media.length} files`;document.querySelectorAll('.media-item').forEach(el=>{el.addEventListener('dragstart',e=>e.dataTransfer.setData('media-path',el.dataset.path));el.addEventListener('dblclick',()=>{let m=state.media.find(x=>x.path===el.dataset.path);if(m)addClip(m,m.type==='audio'?2:0)})})}
function timelineSnapStep(){
 const z=state.zoom;
 return z>=300?.01:z>=180?.05:z>=100?.25:.5;
}
function snapTime(t, threshold=0.12, excludeId=null) {
 const step=timelineSnapStep();
 const pixelLimit=8/pxPerSec();
 const limit=Math.min(step*.5,Math.max(.001,pixelLimit));
 let best=t,dist=limit;
 const grid=Math.round(t/step)*step;
 if(Math.abs(grid-t)<=dist){best=grid;dist=Math.abs(grid-t)}
 const points=[state.playhead];
 for(const c of state.clips){
  if(c.id!==excludeId)points.push(c.start,c.start+c.duration);
 }
 for(const p of points){
  const d=Math.abs(t-p);
  if(d<=dist){dist=d;best=p}
 }
 return best;
}
function updateFrameCounter(){
 const el=$('#frame-counter');
 if(!el)return;
 const fps=Math.max(1,Number($('#fps').value)||25);
 const total=Math.max(0,Math.ceil(duration()*fps));
 const frame=total?Math.min(total,Math.floor(state.playhead*fps)+1):0;
 const raw=Math.floor(Math.max(0,state.playhead)*fps);
 const ff=raw%fps;
 const sec=Math.floor(raw/fps);
 const mm=Math.floor(sec/60);
 const hh=Math.floor(mm/60);
 const tc=String(hh).padStart(2,'0')+':'+String(mm%60).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')+':'+String(ff).padStart(2,'0');
 el.textContent='FRAME '+String(frame).padStart(5,'0')+' / '+String(total).padStart(5,'0')+'   ·   '+fps+' FPS   ·   '+tc;
}
function renderCrossfadeZones(){
 document.querySelectorAll('.crossfade-zone').forEach(el=>el.remove());
 document.querySelectorAll('.track').forEach(trackEl=>{
  const lane=trackEl.querySelector('.track-lane');
  if(!lane)return;
  const id=Number(trackEl.dataset.track);
  const clips=state.clips.filter(c=>c.trackId===id&&(c.type==='video'||c.type==='image'));
  for(let i=0;i<clips.length;i++){
   for(let j=i+1;j<clips.length;j++){
    const a=Math.max(clips[i].start,clips[j].start);
    const b=Math.min(clips[i].start+clips[i].duration,clips[j].start+clips[j].duration);
    if(b-a<=0.01)continue;
    const zone=document.createElement('div');
    zone.className='crossfade-zone';
    zone.style.left=(a*pxPerSec())+'px';
    zone.style.width=((b-a)*pxPerSec())+'px';
    zone.title='Crossfade · '+(b-a).toFixed(2)+' sec';
    lane.appendChild(zone);
   }
  }
 });
}
function renderTimeline(){let inner=$('#timeline-inner'),width=Math.max(900,duration()*pxPerSec()+100);inner.style.width=width+'px';let ruler=$('#ruler');ruler.innerHTML='<div class="ruler-label">TIME</div>';
let maxT=Math.max(5,duration());
let baseStep=state.zoom>=300?.01:state.zoom>=180?.05:state.zoom>=100?.25:1;
let step=Math.max(baseStep,Math.ceil(maxT/baseStep/5000)*baseStep);
let labelStep=state.zoom>=1500?.01:state.zoom>=300?.05:state.zoom>=180?.1:state.zoom>=100?.5:1;
let labelEvery=Math.max(1,Math.round(labelStep/step));
let tickCount=Math.ceil(maxT/step);
for(let i=0;i<=tickCount;i++){
 let t=i*step,x=75+t*pxPerSec();
 let major=i%labelEvery===0;
 let label=state.zoom>=1500?t.toFixed(2):Number.isInteger(t)?t+'s':t.toFixed(2);
 ruler.insertAdjacentHTML('beforeend','<span class="veggix-ruler-tick '+(major?'major':'')+'" style="left:'+x+'px"></span>'+
 (major?'<span class="veggix-ruler-label" style="left:'+x+'px">'+label+'</span>':''));
}$('#tracks').innerHTML=state.tracks.map(tr=>`<div class="track" data-track="${tr.id}"><div class="track-label">${tr.name}</div><div class="track-lane">${state.clips.filter(c=>c.trackId===tr.id).map(c=>`<div class="clip ${c.type} ${c.id===state.selected?'selected':''}" data-id="${c.id}" style="left:${c.start*pxPerSec()}px;width:${Math.max(18,c.duration*pxPerSec())}px" title="${esc(c.name)}">${esc(c.name)}<small>${c.duration.toFixed(2)} sec</small><i class="trim-handle trim-left" data-edge="left"></i><i class="trim-handle trim-right" data-edge="right"></i></div>`).join('')}</div></div>`).join('');renderCrossfadeZones();document.querySelectorAll('.track').forEach(el=>{el.addEventListener('dragover',e=>e.preventDefault());el.addEventListener('drop',e=>{e.preventDefault();let path=e.dataTransfer.getData('media-path');let m=state.media.find(x=>x.path===path);if(m){let r=el.querySelector('.track-lane').getBoundingClientRect(),start=Math.max(0,(e.clientX-r.left)/pxPerSec());addClip(m,Number(el.dataset.track),start)}})});document.querySelectorAll('.clip').forEach(el=>{
 el.addEventListener('click',()=>{state.selected=el.dataset.id;renderInspector();$('#selection-label').textContent=state.clips.find(c=>c.id===state.selected)?.name||'No clip selected'});
 el.addEventListener('dblclick',()=>seekClip(el.dataset.id));
 el.addEventListener('pointerdown',e=>{
  if(e.target.classList.contains('trim-handle')) return;
  const clip=state.clips.find(c=>c.id===el.dataset.id); if(!clip)return;
  const x0=e.clientX, y0=e.clientY, start0=clip.start; let moved=false, saved=false;
  el.setPointerCapture(e.pointerId);
  const move=ev=>{
   const delta=(ev.clientX-x0)/pxPerSec();
   const verticalDelta=ev.clientY-y0;
   if(!moved && Math.abs(delta)<0.035 && Math.abs(verticalDelta)<8)return;
   if(!saved){snapshot();saved=true;} moved=true;
   let proposed=Math.max(0,start0+delta);
   if(!ev.shiftKey){
    const a=snapTime(proposed,0.12,clip.id);
    const b=Math.max(0,snapTime(proposed+clip.duration,0.12,clip.id)-clip.duration);
    proposed=Math.abs(a-proposed)<=Math.abs(b-proposed)?a:b;
   }
   proposed=Math.max(0,proposed);
   $('#playhead').classList.toggle('snapped',Math.abs(proposed-(start0+delta))>0.0001);
   clip.start=proposed;

   const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.track');
   if(target){
    const targetTrack=state.tracks.find(t=>t.id===Number(target.dataset.track));
    const requiredType=clip.type==='audio'?'audio':'video';
    if(targetTrack && targetTrack.type===requiredType){
     clip.trackId=targetTrack.id;
    }
   }

   el.style.left=(clip.start*pxPerSec())+'px';
  };
  const up=()=>{
   el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);$('#playhead').classList.remove('snapped');
   if(moved){render();msg('Clip moved')}
   else {state.selected=clip.id;renderInspector();$('#selection-label').textContent=clip.name;document.querySelectorAll('.clip').forEach(n=>n.classList.toggle('selected',n.dataset.id===clip.id))}
  };
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',up,{once:true});
 });
 el.querySelectorAll('.trim-handle').forEach(handle=>handle.addEventListener('pointerdown',e=>{
  e.stopPropagation();e.preventDefault();const clip=state.clips.find(c=>c.id===el.dataset.id);if(!clip)return;
  snapshot();const x0=e.clientX,start0=clip.start,dur0=clip.duration,in0=clip.sourceIn,edge=handle.dataset.edge;
  handle.setPointerCapture(e.pointerId);
  const move=ev=>{let d=(ev.clientX-x0)/pxPerSec();if(edge==='right')clip.duration=Math.max(.05,dur0+d);else{let nd=Math.max(0,dur0-d);let shift=dur0-nd;clip.start=Math.max(0,start0+shift);clip.sourceIn=Math.max(0,in0+shift);clip.duration=nd;}el.style.left=(clip.start*pxPerSec())+'px';el.style.width=Math.max(18,clip.duration*pxPerSec())+'px';};
  const up=()=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);render();msg('Clip trimmed')};
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up,{once:true});
 }));
 });let x=75+state.playhead*pxPerSec();$('#playhead').style.left=x+'px';
const scroll=$('#timeline-scroll');
if(scroll && state.playing){
 const margin=90;
 if(x>scroll.scrollLeft+scroll.clientWidth-margin){
  scroll.scrollLeft=Math.max(0,x-scroll.clientWidth+margin);
 }else if(x<scroll.scrollLeft+margin){
  scroll.scrollLeft=Math.max(0,x-margin);
 }
}
updateFrameCounter();$('#cursor-time').textContent=fmt(state.playhead);$('#preview-time').textContent=fmt(state.playhead);updateFrameCounter();
$('#marker-count').textContent=`${state.markers.length} markers`;
$('#marker-list').innerHTML=state.markers.length?state.markers.map((m,i)=>`<button class="marker-chip" data-marker="${i}">${esc(m.name)} · ${fmt(m.time)}</button>`).join(''):'No markers';
document.querySelectorAll('[data-marker]').forEach(b=>b.onclick=()=>seek(state.markers[Number(b.dataset.marker)].time));
$('#duration-label').textContent=fmt(duration()).slice(3,8);const secInput=$('#playhead-seconds');if(secInput){secInput.max=String(Math.ceil(duration()));if(document.activeElement!==secInput)secInput.value=String(Math.floor(state.playhead))}}
function renderInspector(){
 const c=state.clips.find(x=>x.id===state.selected);
 $('#selection-label').textContent=c?c.name:'No clip selected';
 if(!c){
  $('#inspector-content').innerHTML='<div class="empty">Select a clip to inspect its properties.</div>';
  return;
 }
 const val=(key,def=0)=>Number.isFinite(Number(c[key]))?Number(c[key]):def;
 let out='';
 out+='<div class="prop"><label>Clip name</label><input id="p-name" value="'+esc(c.name)+'"></div>';
 out+='<div class="prop-row"><div class="prop"><label>Position (sec)</label><input id="p-start" type="number" min="0" step=".01" value="'+c.start.toFixed(2)+'"></div>';
 out+='<div class="prop"><label>Duration (sec)</label><input id="p-duration" type="number" min=".05" step=".01" value="'+c.duration.toFixed(2)+'"></div></div>';
 out+='<div class="prop-row"><div class="prop"><label>Source in (sec)</label><input id="p-in" type="number" min="0" step=".01" value="'+c.sourceIn.toFixed(2)+'"></div>';
 out+='<div class="prop"><label>Track</label><select id="p-track">'+state.tracks.map(t=>'<option value="'+t.id+'" '+(t.id===c.trackId?'selected':'')+'>'+t.name+'</option>').join('')+'</select></div></div>';

 if(c.type==='audio'){
  out+='<div class="prop"><label>Volume · '+Math.round(val('volume',1)*100)+'%</label><input id="p-volume" type="range" min="0" max="2" step=".05" value="'+val('volume',1)+'"></div>';
  out+='<div class="inspector-section">AUDIO EFFECTS</div>';
  out+='<div class="prop"><label>Audio Fade In · '+val('audioFadeIn').toFixed(2)+' sec</label><input id="p-audio-fadein" type="range" min="0" max="10" step=".05" value="'+val('audioFadeIn')+'"></div>';
  out+='<div class="prop"><label>Audio Fade Out · '+val('audioFadeOut').toFixed(2)+' sec</label><input id="p-audio-fadeout" type="range" min="0" max="10" step=".05" value="'+val('audioFadeOut')+'"></div>';
 }
 if(c.type==='video'){
  out+='<div class="prop"><label>Volume · '+Math.round(val('volume',1)*100)+'%</label><input id="p-volume" type="range" min="0" max="2" step=".05" value="'+val('volume',1)+'"></div>';
 }
 if(c.type==='video'||c.type==='image'){
  out+='<div class="inspector-section">VIDEO EFFECTS</div>';
  out+='<div class="prop"><label>Brightness · '+val('brightness').toFixed(2)+'</label><input id="p-brightness" type="range" min="-1" max="1" step=".05" value="'+val('brightness')+'"></div>';
  out+='<div class="prop"><label>Contrast · '+val('contrast',1).toFixed(2)+'</label><input id="p-contrast" type="range" min="0" max="3" step=".05" value="'+val('contrast',1)+'"></div>';
  out+='<div class="prop"><label>Saturation · '+val('saturation',1).toFixed(2)+'</label><input id="p-saturation" type="range" min="0" max="3" step=".05" value="'+val('saturation',1)+'"></div>';
  out+='<div class="prop"><label>Blur · '+val('blur').toFixed(1)+'</label><input id="p-blur" type="range" min="0" max="20" step=".5" value="'+val('blur')+'"></div>';
  out+='<div class="prop"><label>Vignette · '+Math.round(val('vignette'))+'%</label><input id="p-vignette" type="range" min="0" max="100" step="1" value="'+val('vignette')+'"></div>';
  out+='<div class="prop-row"><label class="check-prop"><input id="p-grayscale" type="checkbox" '+(val('grayscale')?'checked':'')+'> Grayscale</label><label class="check-prop"><input id="p-sepia" type="checkbox" '+(val('sepia')?'checked':'')+'> Sepia</label></div>';
  out+='<div class="inspector-section">TRANSITIONS</div>';
  out+='<div class="prop"><label>Transition</label><select id="p-transition"><option value="none" '+(!c.transition||c.transition==='none'?'selected':'')+'>None</option><option value="dissolve" '+(c.transition==='dissolve'?'selected':'')+'>Dissolve</option><option value="crossfade" '+(c.transition==='crossfade'?'selected':'')+'>Crossfade (layer overlap)</option></select></div>';
  out+='<div class="prop"><label>Fade In · '+val('fadeIn').toFixed(2)+' sec</label><input id="p-fadein" type="range" min="0" max="5" step=".05" value="'+val('fadeIn')+'"></div>';
  out+='<div class="prop"><label>Fade Out · '+val('fadeOut').toFixed(2)+' sec</label><input id="p-fadeout" type="range" min="0" max="5" step=".05" value="'+val('fadeOut')+'"></div>';
 }
 out+='<div class="inspector-actions"><button id="p-delete" type="button">Delete clip</button></div>';
 out+='<div class="prop" style="margin-top:18px"><label>Media file</label><span>'+esc(c.mediaPath)+'</span></div>';
 $('#inspector-content').innerHTML=out;

 let editSaved=false;
 const beginEdit=()=>{if(!editSaved){snapshot();editSaved=true}};
 const endEdit=()=>{editSaved=false};
 const refreshPreview=()=>previewAtPlayhead();
 const refreshTimeline=()=>{renderTimeline();refreshPreview()};

 function bindNumber(id,key){
  const el=$('#'+id);if(!el)return;
  el.addEventListener('focus',beginEdit);
  el.addEventListener('change',()=>{
   beginEdit();
   let n=Number(el.value);
   if(!Number.isFinite(n))n=0;
   if(key==='start')c.start=Math.max(0,n);
   else if(key==='duration')c.duration=Math.max(.05,n);
   else if(key==='sourceIn')c.sourceIn=Math.max(0,n);
   else c[key]=n;
   endEdit();refreshTimeline();
  });
 }
 bindNumber('p-start','start');
 bindNumber('p-duration','duration');
 bindNumber('p-in','sourceIn');

 const name=$('#p-name');
 name.addEventListener('focus',beginEdit);
 name.addEventListener('input',()=>{
  c.name=name.value;
  $('#selection-label').textContent=c.name||'Untitled clip';
  const clip=document.querySelector('.clip[data-id="'+c.id+'"]');
  if(clip&&clip.firstChild)clip.firstChild.textContent=c.name;
 });
 name.addEventListener('change',()=>{beginEdit();endEdit();renderTimeline()});

 const track=$('#p-track');
 track.addEventListener('focus',beginEdit);
 track.addEventListener('change',()=>{
  beginEdit();c.trackId=Number(track.value);endEdit();refreshTimeline();
 });

 function bindRange(id,key,format){
  const el=$('#'+id);if(!el)return;
  const update=()=>{
   c[key]=Number(el.value);
   const label=el.parentElement.querySelector('label');
   if(label)label.textContent=format(c[key]);
   refreshPreview();
  };
  el.addEventListener('pointerdown',beginEdit);
  el.addEventListener('keydown',beginEdit);
  el.addEventListener('input',()=>{beginEdit();update()});
  el.addEventListener('change',()=>{beginEdit();update();endEdit()});
 }
 bindRange('p-volume','volume',v=>'Volume · '+Math.round(v*100)+'%');
 bindRange('p-brightness','brightness',v=>'Brightness · '+v.toFixed(2));
 bindRange('p-contrast','contrast',v=>'Contrast · '+v.toFixed(2));
 bindRange('p-saturation','saturation',v=>'Saturation · '+v.toFixed(2));
 bindRange('p-blur','blur',v=>'Blur · '+v.toFixed(1));
 bindRange('p-vignette','vignette',v=>'Vignette · '+Math.round(v)+'%');
 bindRange('p-fadein','fadeIn',v=>'Fade In · '+v.toFixed(2)+' sec');
 bindRange('p-fadeout','fadeOut',v=>'Fade Out · '+v.toFixed(2)+' sec');
 bindRange('p-audio-fadein','audioFadeIn',v=>'Audio Fade In · '+v.toFixed(2)+' sec');
 bindRange('p-audio-fadeout','audioFadeOut',v=>'Audio Fade Out · '+v.toFixed(2)+' sec');

 ['p-grayscale','p-sepia'].forEach(id=>{
  const el=$('#'+id);if(!el)return;
  el.addEventListener('change',()=>{
   beginEdit();c[id==='p-grayscale'?'grayscale':'sepia']=el.checked?1:0;
   endEdit();refreshPreview();
  });
 });
 const transition=$('#p-transition');
 if(transition){
  transition.addEventListener('focus',beginEdit);
  transition.addEventListener('change',()=>{
   beginEdit();c.transition=transition.value;endEdit();refreshPreview();
  });
 }
 $('#p-delete').onclick=deleteSelected;
}
function render(){renderMedia();renderTimeline();renderInspector();$('#project-status').textContent=state.projectName}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function seek(t){state.playhead=Math.max(0,Math.min(duration(),Number(t)||0));renderTimeline();previewAtPlayhead()}
function seekClip(id){let c=state.clips.find(x=>x.id===id);if(c)seek(c.start)}

function centerTimelineOnPlayhead(){
 const scroll=$('#timeline-scroll');
 if(!scroll)return;
 const x=75+state.playhead*pxPerSec();
 const maxScroll=Math.max(0,scroll.scrollWidth-scroll.clientWidth);
 const target=Math.max(0,Math.min(maxScroll,x-scroll.clientWidth/2));
 scroll.scrollTo({left:target,behavior:'smooth'});
}

function seekEditPoint(direction){
 const points=[0,duration()];
 for(const clip of state.clips){
  if(!['video','image','audio','color'].includes(clip.type))continue;
  const start=Math.max(0,Number(clip.start)||0);
  const end=start+Math.max(0,Number(clip.duration)||0);
  points.push(start,end);
 }
 points.sort((a,b)=>a-b);
 const unique=points.filter((point,index)=>index===0||Math.abs(point-points[index-1])>0.001);
 const target=direction>0
  ?unique.find(point=>point>state.playhead+0.001)
  :[...unique].reverse().find(point=>point<state.playhead-0.001);
 if(target!==undefined){
  seek(target);
  centerTimelineOnPlayhead();
 }
}

function activeClip(){return state.clips.filter(c=>state.playhead>=c.start&&state.playhead<c.start+c.duration&&(c.type==='video'||c.type==='image'||c.type==='color')).sort((a,b)=>a.trackId-b.trackId||a.start-b.start)[0]}

// VEGGIX AUDIO DIAGNOSTICS
function logPreviewAudio(reason){
 try{
  const rows=['===== '+new Date().toISOString()+' | '+reason+' ====='];
  ['video-preview','video-preview-b'].forEach(id=>{
   const v=document.getElementById(id);
   if(!v){rows.push(id+': NOT FOUND');return;}
   rows.push(JSON.stringify({
    id,
    muted:v.muted,
    defaultMuted:v.defaultMuted,
    volume:v.volume,
    paused:v.paused,
    readyState:v.readyState,
    currentTime:Number(v.currentTime.toFixed(3)),
    src:v.currentSrc
   }));
  });
  window.veggix.audioDebugLog(rows.join('\n'));
 }catch(e){console.error('Audio diagnostics:',e);}
}

let previewSource=null;
let secondaryPreviewSource=null;
let transitionDebugKey='';


// Veggix Vegas: sinhronizovana reprodukcija audio-klipova sa timeline-a.
const timelineAudioPlayers = new Map();

function syncTimelineAudio(){
 const activeIds = new Set();

 for(const clip of state.clips){
  if(clip.type !== 'audio') continue;

  const end = Number(clip.start) + Number(clip.duration);
  const active = state.playhead >= Number(clip.start) && state.playhead < end;

  if(!active) continue;

  const media = state.media.find(m => m.path === clip.mediaPath);
  if(!media || !media.url) continue;

  activeIds.add(clip.id);

  let player = timelineAudioPlayers.get(clip.id);

  if(!player){
   const audio = new Audio();
   audio.preload = 'auto';
   player = { audio, source: null, needsSeek: true };
   timelineAudioPlayers.set(clip.id, player);
  }

  const audio = player.audio;

  if(player.source !== media.url){
   audio.pause();
   audio.src = media.url;
   audio.load();
   player.source = media.url;
   player.needsSeek = true;
  }

  const elapsed = Math.max(0, state.playhead - Number(clip.start));
  const target = Math.max(0, Number(clip.sourceIn || 0) + elapsed);

  const clipDuration = Math.max(0.001, Number(clip.duration) || 0.001);
  const fadeIn = Math.min(clipDuration, Math.max(0, Number(clip.audioFadeIn) || 0));
  const fadeOut = Math.min(clipDuration, Math.max(0, Number(clip.audioFadeOut) || 0));

  let fadeVolume = 1;

  if(fadeIn > 0) fadeVolume = Math.min(fadeVolume, elapsed / fadeIn);
  if(fadeOut > 0) fadeVolume = Math.min(fadeVolume, (clipDuration - elapsed) / fadeOut);

  const clipVolume = Math.max(0, Math.min(1, Number(clip.volume ?? 1)));
  audio.volume = Math.max(0, Math.min(1, clipVolume * fadeVolume));

  if(audio.readyState >= 1){
   const drift = Math.abs((audio.currentTime || 0) - target);

   if(player.needsSeek || drift > 0.45){
    try{
     audio.currentTime = target;
     player.needsSeek = false;
    }catch(e){}
   }

   if(state.playing){
    if(audio.paused){
     audio.play().catch(e => console.warn('Timeline audio playback:', e));
    }
   }else{
    audio.pause();
   }
  }else{
   audio.pause();
  }
 }

 // Zaustavi reproduktore čiji klipovi trenutno nisu aktivni.
 for(const [id, player] of timelineAudioPlayers){
  if(!activeIds.has(id)){
   player.audio.pause();

   // Oslobodi memoriju za klipove koji su obrisani iz projekta.
   if(!state.clips.some(c => c.id === id)){
    player.audio.removeAttribute('src');
    player.audio.load();
    timelineAudioPlayers.delete(id);
   }
  }
 }
}

function previewFilter(c){
 return `brightness(${1+Number(c.brightness||0)}) contrast(${Number(c.contrast??1)}) saturate(${Number(c.saturation??1)}) blur(${Number(c.blur||0)}px) ${Number(c.grayscale)?'grayscale(1)':''} ${Number(c.sepia)?'sepia(1)':''}`;
}

function clipFadeOpacity(c){
 const elapsed=Math.max(0,state.playhead-Number(c.start||0));
 const duration=Math.max(.001,Number(c.duration)||.001);
 const fadeIn=Math.min(duration,Math.max(0,Number(c.fadeIn)||0));
 const fadeOut=Math.min(duration,Math.max(0,Number(c.fadeOut)||0));
 let opacity=1;

 if(fadeIn>0)opacity=Math.min(opacity,elapsed/fadeIn);
 if(fadeOut>0)opacity=Math.min(opacity,(duration-elapsed)/fadeOut);

 return Math.max(0,Math.min(1,opacity));
}

function setVignettePreview(value){
 const layer=$('#vignette-overlay');
 const stage=$('#preview-stage');
 if(!layer||!stage)return;

 const amount=Math.max(0,Math.min(100,Number(value)||0));
 const media=[
  $('#video-preview'),
  $('#image-preview'),
  $('#video-preview-b'),
  $('#image-preview-b')
 ].find(el=>{
  if(!el||!el.classList.contains('active'))return false;
  return (el.videoWidth||el.naturalWidth||0)>0;
 });

 if(!media){
  layer.style.opacity='0';
  return;
 }

 const sourceWidth=media.videoWidth||media.naturalWidth;
 const sourceHeight=media.videoHeight||media.naturalHeight;
 const stageWidth=stage.clientWidth;
 const stageHeight=stage.clientHeight;

 if(!sourceWidth||!sourceHeight||!stageWidth||!stageHeight){
  layer.style.opacity='0';
  return;
 }

 const scale=Math.min(stageWidth/sourceWidth,stageHeight/sourceHeight);
 const width=sourceWidth*scale;
 const height=sourceHeight*scale;

 layer.style.left=((stageWidth-width)/2)+'px';
 layer.style.top=((stageHeight-height)/2)+'px';
 layer.style.width=width+'px';
 layer.style.height=height+'px';
 layer.style.right='auto';
 layer.style.bottom='auto';
 layer.style.opacity=String(amount/100);
}

function clearSecondaryPreview(){
 const v=$('#video-preview-b'),im=$('#image-preview-b');
 v.pause();
 v.classList.remove('active');
 im.classList.remove('active');
 v.style.opacity='0';
 im.style.opacity='0';
 v.style.webkitMaskImage='';
 v.style.maskImage='';
 im.style.webkitMaskImage='';
 im.style.maskImage='';
 secondaryPreviewSource=null;
}

function dissolvePreviewMask(progress){
 const columns=32,rows=18,total=columns*rows;
 const count=Math.max(0,Math.min(total,Math.round(progress*total)));

 const tiles=Array.from({length:total},(_,i)=>({
  i,
  order:((i*2654435761)>>>0)
 })).sort((a,b)=>a.order-b.order);

 const rects=tiles.slice(0,count).map(({i})=>{
  const x=i%columns,y=Math.floor(i/columns);
  return `<rect x="${x*10}" y="${y*10}" width="10.5" height="10.5" fill="white"/>`;
 }).join("");

 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">${rects}</svg>`;
 return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function setSecondaryPreview(c,opacity,transitionType='crossfade'){
 const v=$('#video-preview-b'),im=$('#image-preview-b');
 const m=state.media.find(x=>x.path===c.mediaPath);
 if(!m){clearSecondaryPreview();return}

 const isDissolve=transitionType==='dissolve';
 const clipOpacity=clipFadeOpacity(c);
 const layerOpacity=(isDissolve?1:opacity)*clipOpacity;
 const mask=isDissolve?dissolvePreviewMask(opacity):'';

 if(c.type==='video'){
  im.classList.remove('active');
  v.removeAttribute('muted');
  v.muted=false;
  v.volume=Math.max(0,Math.min(1,Number(c.volume??1)));
  v.classList.add('active');
  v.style.opacity=String(layerOpacity);
  v.style.webkitMaskImage=mask;
  v.style.maskImage=mask;
  v.style.webkitMaskSize='100% 100%';
  v.style.maskSize='100% 100%';
  v.style.webkitMaskRepeat='no-repeat';
  v.style.maskRepeat='no-repeat';
  v.style.filter=previewFilter(c);

  if(secondaryPreviewSource!==c.id||v.src!==m.url){
   v.pause();
   v.src=m.url;
   secondaryPreviewSource=c.id;
   v.addEventListener('loadedmetadata',()=>{
    if(secondaryPreviewSource===c.id){
     const t=Math.max(0,c.sourceIn+state.playhead-c.start);
     try{v.currentTime=t}catch{}
    }
   },{once:true});
  }

  const target=Math.max(0,c.sourceIn+state.playhead-c.start);
  if(v.readyState>=1&&v.paused&&Math.abs((v.currentTime||0)-target)>.18){
   try{v.currentTime=target}catch{}
  }
  if(state.playing&&v.paused){
   v.play().catch(e=>{
    if(!v.dataset.playErrorLogged){
     v.dataset.playErrorLogged='1';
     logPreviewAudio('SECONDARY PLAY ERROR: '+e.name+' - '+e.message);
    }
   });
  }
  if(!state.playing&&!v.paused)v.pause();
 }else{
  v.pause();
  v.classList.remove('active');
  if(secondaryPreviewSource!==c.id||im.src!==m.url)im.src=m.url;
  im.classList.add('active');
  im.style.opacity=String(layerOpacity);
  im.style.webkitMaskImage=mask;
  im.style.maskImage=mask;
  im.style.webkitMaskSize='100% 100%';
  im.style.maskSize='100% 100%';
  im.style.webkitMaskRepeat='no-repeat';
  im.style.maskRepeat='no-repeat';
  im.style.filter=previewFilter(c);
  secondaryPreviewSource=c.id;
 }
}

function previewAtPlayhead(){
 syncTimelineAudio();
 const c=activeClip();

 // Ako je dolazni video već učitan u sekundarnom sloju,
 // prebaci ga u glavni sloj bez ponovnog učitavanja fajla.
 if(c && c.type==='video' && secondaryPreviewSource===c.id && previewSource!==c.id){
  const primary=$('#video-preview');
  const secondary=$('#video-preview-b');
  const previousSource=previewSource;

  primary.id='video-preview-b';
  secondary.id='video-preview';

  // Sakrij prethodni glavni video nakon zamene slojeva.
  primary.classList.remove('active');
  primary.style.opacity='0';

  primary.removeAttribute('controls');
  primary.muted=true;
  primary.volume=0;

  secondary.removeAttribute('muted');
  secondary.muted=false;
  secondary.setAttribute('controls','');
  secondary.style.opacity='1';
  secondary.style.webkitMaskImage='';
  secondary.style.maskImage='';
  secondary.style.webkitMaskSize='';
  secondary.style.maskSize='';
  secondary.style.webkitMaskRepeat='';
  secondary.style.maskRepeat='';
  secondary.volume=Math.max(0,Math.min(1,Number(c.volume??1)));

  previewSource=c.id;
  secondaryPreviewSource=previousSource;
 }

 const v=$('#video-preview'),im=$('#image-preview'),ph=$('.preview-placeholder');
 const stage=$('#preview-stage');

 if(!c){
  v.pause();v.classList.remove('active');
  im.classList.remove('active');
  ph.style.setProperty('display','flex','important');
  stage.style.setProperty('background','#090a0c','important');
  previewSource=null;
  clearSecondaryPreview();
  return;
 }

 if(c.type==='color'){
  const underlay=state.clips
   .filter(x=>
    x.id!==c.id &&
    x.type==='video' &&
    state.playhead>=Number(x.start) &&
    state.playhead<Number(x.start)+Number(x.duration)
   )
   .sort((a,b)=>a.trackId-b.trackId||a.start-b.start)[0];

  const underlayMedia=underlay
   ?state.media.find(x=>x.path===underlay.mediaPath)
   :null;

  im.classList.remove('active');
  im.style.opacity='0';
  v.classList.remove('active');
  v.style.opacity='0';
  v.style.webkitMaskImage='';
  v.style.maskImage='';

  ph.style.setProperty('display','none','important');
  stage.style.setProperty('background','#000000','important');
  setVignettePreview(0);

  clearSecondaryPreview();

  if(underlay&&underlayMedia&&underlayMedia.url){
   if(previewSource!==underlay.id||v.src!==underlayMedia.url){
    v.pause();
    v.src=underlayMedia.url;
    previewSource=underlay.id;

    v.addEventListener('loadedmetadata',()=>{
     if(previewSource===underlay.id){
      const t=Math.max(0,Number(underlay.sourceIn||0)+state.playhead-Number(underlay.start));
      try{v.currentTime=t}catch{}
     }
    },{once:true});
   }

   const target=Math.max(0,Number(underlay.sourceIn||0)+state.playhead-Number(underlay.start));

   if(v.readyState>=1&&v.paused&&Math.abs((v.currentTime||0)-target)>.18){
    try{v.currentTime=target}catch{}
   }

   v.removeAttribute('muted');
   v.muted=false;
   v.volume=Math.max(0,Math.min(1,Number(underlay.volume??1)));

   if(state.playing&&v.paused)v.play().catch(()=>{});
   if(!state.playing&&!v.paused)v.pause();
  }else{
   v.pause();
   previewSource=c.id;
  }

  return;
 }

 stage.style.setProperty('background','#090a0c','important');

 const m=state.media.find(x=>x.path===c.mediaPath);
 if(!m){
  setVignettePreview(0);
  ph.style.setProperty('display','flex','important');
  stage.style.setProperty('background','#090a0c','important');
  clearSecondaryPreview();
  return;
 }
 ph.style.setProperty('display','none','important');

 if(c.type==='video'){
  im.classList.remove('active');
  v.classList.add('active');
  v.style.opacity=String(clipFadeOpacity(c));
  if(previewSource!==c.id||v.src!==m.url){
   v.pause();
   v.src=m.url;
   previewSource=c.id;
   v.addEventListener('loadedmetadata',()=>{
    if(previewSource===c.id){
     const t=Math.max(0,c.sourceIn+state.playhead-c.start);
     try{v.currentTime=t}catch{}
    }
   },{once:true});
  }
  const target=Math.max(0,c.sourceIn+state.playhead-c.start);
  if(v.readyState>=1&&v.paused&&Math.abs((v.currentTime||0)-target)>.18){
   try{v.currentTime=target}catch{}
  }
  v.style.filter=previewFilter(c);
  if(state.playing&&v.paused)v.play().catch(()=>{});
  if(!state.playing&&!v.paused)v.pause();
 }else{
  v.pause();
  v.classList.remove('active');
  if(previewSource!==c.id||im.src!==m.url)im.src=m.url;
  im.classList.add('active');
  previewSource=c.id;
  im.style.opacity=String(clipFadeOpacity(c));
  im.style.filter=previewFilter(c);
 }

 // Pronađi dolazni klip koji se preklapa sa trenutnim klipom
 // na istoj traci, prema pravilima korišćenim pri izvozu.
 const incoming=state.clips
  .filter(n=>
   n.id!==c.id &&
   n.trackId===c.trackId &&
   (n.transition==='crossfade'||n.transition==='dissolve') &&
   n.start>c.start &&
   state.playhead>=n.start &&
   state.playhead<c.start+c.duration &&
   n.start+n.duration>=c.start+c.duration-.01
  )
  .sort((a,b)=>a.start-b.start)[0];

 if(incoming){
  const overlap=Math.min(
   c.start+c.duration,
   incoming.start+incoming.duration
  )-incoming.start;

  if(overlap>.01){
   const progress=Math.max(0,Math.min(1,
    (state.playhead-incoming.start)/overlap
   ));
   setSecondaryPreview(incoming,progress,incoming.transition);
   const vignetteOut=Number(c.vignette)||0;
   const vignetteIn=Number(incoming.vignette)||0;
   setVignettePreview(vignetteOut*(1-progress)+vignetteIn*progress);

   // Postepeno mešanje zvuka tokom prelaza.
   const outgoingVideo=$('#video-preview');
   const incomingVideo=$('#video-preview-b');

   if(c.type==='video'){
    outgoingVideo.muted=false;
    outgoingVideo.volume=Math.max(0,Math.min(1,Number(c.volume??1)*(1-progress)));
   }else{
    outgoingVideo.volume=0;
   }

   if(incoming.type==='video'){
    incomingVideo.removeAttribute('muted');
    incomingVideo.muted=false;
    incomingVideo.volume=Math.max(0,Math.min(1,Number(incoming.volume??1)*progress));
   }

   // Privremena dijagnostika: zabeleži četiri faze prelaza.
   const debugBucket=Math.min(3,Math.floor(progress*4));
   const debugKey=c.id+'>'+incoming.id+':'+debugBucket;
   if(debugKey!==transitionDebugKey){
    transitionDebugKey=debugKey;
    logPreviewAudio(
     'TRANSITION PREVIEW progress='+progress.toFixed(3)+
     ' bucket='+debugBucket+
     ' outgoing='+c.name+
     ' incoming='+incoming.name+
     ' outgoingTime='+outgoingVideo.currentTime.toFixed(3)+
     ' incomingTime='+incomingVideo.currentTime.toFixed(3)
    );
   }

   return;
  }
 }

 // Normalna jačina zvuka kada nema aktivnog prelaza.
 if(c.type==='video'){
  v.removeAttribute('muted');
  v.muted=false;
  v.volume=Math.max(0,Math.min(1,Number(c.volume??1)));
 }

 clearSecondaryPreview();
 setVignettePreview(c.vignette);
 logPreviewAudio(
  'NO TRANSITION playhead='+state.playhead.toFixed(3)+
  ' active='+c.id+
  ' track='+c.trackId+
  ' start='+c.start+
  ' end='+(c.start+c.duration)+
  ' candidates='+JSON.stringify(state.clips
   .map(n=>({id:n.id,track:n.trackId,start:n.start,end:n.start+n.duration,transition:n.transition,type:n.type,name:n.name})))
 );
}
function split(){let c=state.clips.find(x=>x.id===state.selected)||activeClip();if(!c||state.playhead<=c.start+.02||state.playhead>=c.start+c.duration-.02){msg('Place playhead inside a clip to split');return}snapshot();let right={...c,id:crypto.randomUUID(),start:state.playhead,sourceIn:c.sourceIn+state.playhead-c.start,duration:c.start+c.duration-state.playhead};c.duration=state.playhead-c.start;state.clips.push(right);state.selected=right.id;render();msg('Clip split')}
function deleteSelected(){if(!state.selected)return;snapshot();state.clips=state.clips.filter(c=>c.id!==state.selected);state.selected=null;render();msg('Clip deleted')}
function undo(){if(!state.history.length)return;state.future.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));restore(state.history.pop());msg('Undo')}
function redo(){if(!state.future.length)return;state.history.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));restore(state.future.pop());msg('Redo')}
async function save(){let data={format:'veggix-vegas',version:5,projectName:state.projectName,fps:Number($('#fps').value),resolution:$('#resolution').value,media:state.media,clips:state.clips,tracks:state.tracks,markers:state.markers};let p=await window.veggix.saveProject(data);if(p){state.projectName=p.split('/').pop();render();msg('Project saved')}}
async function openProject(){let d=await window.veggix.openProject();if(!d)return;if(d.format!=='veggix-vegas'){msg('Unsupported project file');return}state.media=d.media||[];state.clips=(d.clips||[]).map(c=>({volume:1,brightness:0,contrast:1,saturation:1,blur:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none',...c}));state.tracks=d.tracks||state.tracks;state.markers=d.markers||[];state.projectName=d.projectName||'Project';state.fps=d.fps||25;$('#fps').value=state.fps;if(d.resolution)$('#resolution').value=d.resolution;state.selected=null;state.playhead=0;state.history=[];state.future=[];render();msg('Project loaded')}
function newProject(){if(!confirm('Create a new project? Unsaved changes will be lost.'))return;state.media=[];state.clips=[];state.markers=[];state.selected=null;state.playhead=0;state.projectName='Untitled project';state.history=[];state.future=[];render();msg('New project')}
function togglePlay(){
 if(state.playing){state.playing=false;lastPlaybackTick=0;$('#video-preview').pause();syncTimelineAudio();$('#play-btn').textContent='▶';$('#play-state').textContent='PAUSED';return}
 if(!state.clips.length){msg('Add a clip to the timeline first');return}
 if(state.playhead>=duration())state.playhead=0;
 state.playing=true;$('#play-btn').textContent='Ⅱ';$('#play-state').textContent='PLAYING';previewAtPlayhead();logPreviewAudio('PLAY START');
}
function stop(){state.playing=false;lastPlaybackTick=0;$('#video-preview').pause();$('#play-btn').textContent='▶';$('#play-state').textContent='READY';seek(0)}
let lastPlaybackTick=0;
setInterval(()=>{
 if(!state.playing)return;
 const now=performance.now();if(!lastPlaybackTick)lastPlaybackTick=now;
 const delta=Math.min(.1,(now-lastPlaybackTick)/1000);lastPlaybackTick=now;
 state.playhead+=delta;
 if(state.playhead>=duration()){state.playhead=duration();state.playing=false;$('#video-preview').pause();$('#play-btn').textContent='▶';$('#play-state').textContent='END';lastPlaybackTick=0;renderTimeline();previewAtPlayhead();return}
 previewAtPlayhead();renderTimeline();
},40);

function addTrack(type){snapshot();const same=state.tracks.filter(t=>t.type===type).length;const id=Math.max(-1,...state.tracks.map(t=>t.id))+1;state.tracks.push({id,name:`${type.toUpperCase()} ${same+1}`,type});render();msg(`${type} track added`)}
function addMarker(){snapshot();state.markers.push({time:state.playhead,name:`Marker ${state.markers.length+1}`});state.markers.sort((a,b)=>a.time-b.time);renderTimeline();msg('Marker added')}
function duplicateSelected(){const c=state.clips.find(x=>x.id===state.selected);if(!c)return;snapshot();const copy={...c,id:crypto.randomUUID(),start:c.start+c.duration};state.clips.push(copy);state.selected=copy.id;render();msg('Clip duplicated')}
function rippleDelete(){const c=state.clips.find(x=>x.id===state.selected);if(!c)return;snapshot();const end=c.start+c.duration,delta=c.duration;state.clips=state.clips.filter(x=>x.id!==c.id).map(x=>x.start>=end?{...x,start:Math.max(0,x.start-delta)}:x);state.selected=null;render();msg('Ripple delete applied')}
function deleteTrack(id){const tr=state.tracks.find(t=>t.id===id);if(!tr)return;if(!confirm(`Delete ${tr.name} and its clips?`))return;snapshot();state.clips=state.clips.filter(c=>c.trackId!==id);state.tracks=state.tracks.filter(t=>t.id!==id);state.selected=null;render()}
$('#tracks').addEventListener('contextmenu',e=>{const label=e.target.closest('.track-label');if(!label)return;e.preventDefault();deleteTrack(Number(label.closest('.track').dataset.track));});

let renderBusy=false;
function openRender(){ $('#render-modal').classList.remove('hidden'); $('#render-status').textContent='Ready to render'; $('#render-progress-bar').style.width='0%'; }
$('#render-close').onclick=()=>{if(!renderBusy)$('#render-modal').classList.add('hidden')};
$('#render-start').onclick=async()=>{
 if(renderBusy)return;
 const format=$('#render-format').value;
 const {filePath}=await window.veggix.chooseRenderPath(`${$('#render-name').value||'Veggix-Export'}.${format}`);
 if(!filePath)return;
 renderBusy=true;$('#render-start').disabled=true;$('#render-cancel').textContent='Stop render';$('#render-status').textContent='Rendering…';
 try{
   const result=await window.veggix.renderProject({outputPath:filePath,clips:state.clips,fps:Number($('#fps').value),resolution:$('#resolution').value});
   $('#render-progress-bar').style.width='100%';$('#render-status').textContent=`Completed: ${result.outputPath}`;msg('Render completed');
 }catch(err){$('#render-status').textContent=err.message;msg('Render failed')}
 finally{renderBusy=false;$('#render-start').disabled=false;$('#render-cancel').textContent='Close';}
};
$('#render-cancel').onclick=async()=>{if(renderBusy){await window.veggix.cancelRender();$('#render-status').textContent='Stopping render…'}else $('#render-modal').classList.add('hidden')};
window.veggix.onRenderProgress(data=>{$('#render-status').textContent=`Rendering… ${data.time}`;});
document.addEventListener('click',e=>{let b=e.target.closest('[data-action]');if(!b)return;({'add-color':addColor,import:importMedia,save,open:openProject,new:newProject,undo,redo,split,delete:deleteSelected,duplicate:duplicateSelected,ripple:rippleDelete,zoomin:()=>{state.zoom=Math.min(2000,state.zoom*1.25);renderTimeline()},zoomout:()=>{state.zoom=Math.max(25,state.zoom/1.25);renderTimeline()},export:openRender,'add-video-track':()=>addTrack('video'),'add-audio-track':()=>addTrack('audio'),marker:addMarker}[b.dataset.action]||(()=>{}))()});
$('#media-search').addEventListener('input',renderMedia);$('#media-filter').addEventListener('change',renderMedia);$('#play-btn').onclick=togglePlay;$('#stop-btn').onclick=stop;$('#to-start').onclick=()=>seek(0);$('#to-end').onclick=()=>seek(duration());$('#prev-edit').onclick=()=>seekEditPoint(-1);$('#next-edit').onclick=()=>seekEditPoint(1);$('#fps').onchange=e=>{state.fps=Number(e.target.value);renderTimeline()};$('#timeline-inner').addEventListener('click',e=>{
 if(e.target.closest('.clip'))return;
 const r=$('#timeline-inner').getBoundingClientRect();
 const t=Math.max(0,(e.clientX-r.left-75)/pxPerSec());
 seek(e.shiftKey?t:snapTime(t));
});
{
 const ruler=$('#ruler');
 let dragging=false;
 const move=e=>{
  if(!dragging)return;
  const r=$('#timeline-inner').getBoundingClientRect();
  const t=Math.max(0,(e.clientX-r.left-75)/pxPerSec());
  seek(e.shiftKey?t:snapTime(t));
 };
 ruler.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  dragging=true;
  ruler.setPointerCapture(e.pointerId);
  move(e);
  e.preventDefault();
 });
 ruler.addEventListener('pointermove',move);
 const end=()=>{dragging=false};
 ruler.addEventListener('pointerup',end);
 ruler.addEventListener('pointercancel',end);
}
const secondsInput=$('#playhead-seconds');
function applySecondsInput(){const value=Number(secondsInput.value);if(Number.isFinite(value))seek(Math.max(0,Math.min(duration(),value)));secondsInput.value=String(Math.floor(state.playhead));}
secondsInput.addEventListener('change',applySecondsInput);
secondsInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applySecondsInput();secondsInput.blur();}});
document.addEventListener('keydown',e=>{
 if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName))return;
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&e.shiftKey){
  e.preventDefault();
  if(state.playing){
   state.playing=false;
   lastPlaybackTick=0;
   $('#video-preview').pause();
   syncTimelineAudio();
   $('#play-btn').textContent='▶';
  }
  seekEditPoint(e.key==='ArrowRight'?1:-1);
  $('#play-state').textContent='EDIT POINT';
  return;
 }
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  e.preventDefault();
  if(state.playing){state.playing=false;lastPlaybackTick=0;$('#video-preview').pause();syncTimelineAudio();$('#play-btn').textContent='▶';}
  seek(state.playhead+(e.key==='ArrowRight'?1:-1)/Math.max(1,state.fps));
  $('#play-state').textContent='FRAME STEP';
  return;
 }
 if(e.code==='Space'){e.preventDefault();togglePlay()}
 if(e.key.toLowerCase()==='s')split();
 if(e.key==='Delete'||e.key==='Backspace')deleteSelected();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicateSelected()}
 if(e.key.toLowerCase()==='m')addMarker();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()}
});
render();
// Lightweight crash-recovery snapshot (media references remain on their original disk paths).
const RECOVERY_KEY='veggix-vegas-autosave-v04';
function autosave(){try{localStorage.setItem(RECOVERY_KEY,JSON.stringify({format:'veggix-vegas',version:4,projectName:state.projectName,media:state.media,clips:state.clips,tracks:state.tracks,markers:state.markers,fps:state.fps,resolution:$('#resolution').value,updatedAt:Date.now()}));}catch(e){msg('Autosave unavailable: storage limit reached')}}
setInterval(autosave,15000);
try{const recovery=JSON.parse(localStorage.getItem(RECOVERY_KEY)||'null');if(recovery&&recovery.clips&&recovery.clips.length&&confirm('Recover the last autosaved Veggix Vegas session?')){state.media=recovery.media||[];state.clips=(recovery.clips||[]).map(c=>({volume:1,brightness:0,contrast:1,saturation:1,blur:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none',...c}));state.tracks=recovery.tracks||state.tracks;state.markers=recovery.markers||[];state.projectName=recovery.projectName||'Recovered project';state.fps=recovery.fps||25;$('#fps').value=state.fps;if(recovery.resolution)$('#resolution').value=recovery.resolution;render();msg('Session recovered');}}catch(e){}
