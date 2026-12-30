const $=s=>document.querySelector(s);
let previewMasterVolume = 0.5;
let previewMasterMuted = false;

function applyPreviewMasterVolume(){
 const master = previewMasterMuted ? 0 : previewMasterVolume;

 document.querySelectorAll(
  '#video-preview, #video-preview-b, #preview-layers video'
 ).forEach(element=>{
  if(Number.isFinite(element._veggixPreviewBaseVolume)){
   element.volume = Math.max(0,Math.min(1,
    element._veggixPreviewBaseVolume * master
   ));
  }
 });

 for(const player of timelineAudioPlayers.values()){
  const audio = player.audio;
  if(Number.isFinite(audio._veggixPreviewBaseVolume)){
   audio.volume = Math.max(0,Math.min(1,
    audio._veggixPreviewBaseVolume * master
   ));
  }
 }
}

function setTimelinePreviewVolume(element, baseVolume){
 if(!element)return;
 element._veggixPreviewBaseVolume =
  Math.max(0,Math.min(1,Number(baseVolume)||0));
 applyPreviewMasterVolume();
}

function updatePreviewVolumeUI(){
 const slider = $('#preview-volume');
 const button = $('#preview-mute');
 const value = $('#preview-volume-value');
 if(!slider || !button || !value)return;

 slider.value = String(Math.round(previewMasterVolume*100));
 value.textContent = slider.value + '%';
 const silent = previewMasterMuted || previewMasterVolume === 0;
 button.textContent = silent ? '🔇' : '🔊';
 button.title = silent ? 'Unmute Preview' : 'Mute Preview';
 button.setAttribute('aria-label',button.title);
}

function initPreviewVolumeControl(){
 const slider = $('#preview-volume');
 const button = $('#preview-mute');
 if(!slider || !button)return;

 slider.addEventListener('input',()=>{
  previewMasterVolume = Math.max(0,Math.min(1,Number(slider.value)/100));
  if(previewMasterVolume > 0)previewMasterMuted = false;
  applyPreviewMasterVolume();
  updatePreviewVolumeUI();
 });

 slider.addEventListener('wheel',(event)=>{
  event.preventDefault();

  if(event.deltaY === 0)return;

  const direction = event.deltaY < 0 ? 1 : -1;
  const next = Math.max(0,Math.min(100,Number(slider.value) + direction * 5));

  slider.value = String(next);
  previewMasterVolume = next / 100;

  if(previewMasterVolume > 0)previewMasterMuted = false;

  applyPreviewMasterVolume();
  updatePreviewVolumeUI();
 },{passive:false});

 button.addEventListener('click',()=>{
  previewMasterMuted = !previewMasterMuted;
  applyPreviewMasterVolume();
  updatePreviewVolumeUI();
 });

 updatePreviewVolumeUI();
}

const state={media:[],clips:[],tracks:[{id:0,name:'VIDEO 1',type:'video'},{id:1,name:'VIDEO 2',type:'video'},{id:2,name:'AUDIO 1',type:'audio'},{id:3,name:'AUDIO 2',type:'audio'}],selected:null,playhead:0,zoom:100,playing:false,history:[],future:[],markers:[],projectName:'Untitled project',fps:25};
const pxPerSec=()=>state.zoom;
const fmt=t=>{t=Math.max(0,t||0);let h=Math.floor(t/3600),m=Math.floor(t%3600/60),s=Math.floor(t%60),f=Math.floor((t%1)*state.fps);return [h,m,s,f].map(n=>String(n).padStart(2,'0')).join(':')};
const duration=()=>Math.max(0,...state.clips.map(c=>c.start+c.duration));
const timelineEnd=()=>Math.max(0,duration());
function snapshot(){state.history.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));if(state.history.length>60)state.history.shift();state.future=[]}
function restore(raw){const d=JSON.parse(raw);state.clips=d.clips;state.media=d.media;state.tracks=d.tracks;state.markers=d.markers||state.markers;state.selected=null;render();previewAtPlayhead()}
function msg(s){$('#footer-message').textContent=s}
// ---- Multi-selection: state.selected is the primary clip, state.selection holds all selected ids.
// The list is only valid while it contains state.selected, so any code that sets state.selected alone
// naturally collapses the selection to that single clip.
function isSel(id){return id===state.selected||(Array.isArray(state.selection)&&state.selection.includes(state.selected)&&state.selection.includes(id))}
function selIds(){
 if(!state.selected)return [];
 if(Array.isArray(state.selection)&&state.selection.includes(state.selected))return state.selection.filter(id=>state.clips.some(c=>c.id===id));
 return state.clips.some(c=>c.id===state.selected)?[state.selected]:[];
}
function selClips(){const ids=new Set(selIds());return state.clips.filter(c=>ids.has(c.id))}
function updateSelectionUI(){
 const ids=new Set(selIds());
 document.querySelectorAll('.clip').forEach(n=>n.classList.toggle('selected',ids.has(n.dataset.id)));
 const c=state.clips.find(x=>x.id===state.selected);
 $('#selection-label').textContent=ids.size>1?ids.size+' clips selected':(c?c.name:'No clip selected');
}
function setSelection(ids,primary){
 ids=[...new Set(ids)].filter(id=>state.clips.some(c=>c.id===id));
 state.selection=ids;
 state.selected=ids.length?(ids.includes(primary)?primary:ids[ids.length-1]):null;
 renderInspector();
 updateSelectionUI();
}
function toggleSelect(id){
 const ids=selIds();
 if(ids.includes(id))setSelection(ids.filter(x=>x!==id));
 else setSelection([...ids,id],id);
}
// ---- Clip speed / reverse (state.clips[].speed, .reverse; source time = sourceIn + timeline time * speed)
function clipSpeed(c){const s=Number(c&&c.speed);return Number.isFinite(s)&&s>0?Math.min(4,Math.max(0.25,s)):1}
function clipSrcTime(c,t){
 if(t===undefined)t=state.playhead;
 const dur=Number(c.duration)||0,el=Math.max(0,t-Number(c.start||0));
 const rel=c.reverse?Math.max(0,dur-el):el;
 return Math.max(0,Number(c.sourceIn||0)+rel*clipSpeed(c));
}
function applyRate(el,c){const s=clipSpeed(c);if(el.playbackRate!==s)el.playbackRate=s}
function speedLabel(c){const s=clipSpeed(c);return (c.reverse?'◀ ':'')+(Math.abs(s-1)>1e-6?s+'×':'')}
function selectAllClips(){setSelection(state.clips.map(c=>c.id));msg(state.clips.length+' clip(s) selected')}
function kind(m){let e=m.name.split('.').pop().toLowerCase();return ['mp4','mkv','mov','webm','avi'].includes(e)?'video':['mp3','wav','ogg','flac','m4a','aac'].includes(e)?'audio':'image'}
// ---- Media cache: thumbnails and preview proxies (kept outside project data) ----
const proxyUrls=new Map(),thumbUrls=new Map(),mediaPrep=new Set();
function proxyEnabled(){const t=document.getElementById('proxy-toggle');return !t||t.checked}
function vidSrc(m){return(proxyEnabled()&&m.type==='video'&&proxyUrls.get(m.path))||m.url}
function needsProxy(m){
 if(m.type!=='video')return false;
 const v=(m.meta&&m.meta.streams||[]).find(s=>s.codec_type==='video');
 if(!v)return false;
 const light=['h264','vp8','vp9'];
 return Math.min(v.width||0,v.height||0)>720||!light.includes(v.codec_name);
}
async function prepareMedia(m){
 if(!m||!m.path||(m.type!=='video'&&m.type!=='image')||mediaPrep.has(m.path))return;
 mediaPrep.add(m.path);
 try{
  if(!thumbUrls.has(m.path)){
   const t=await window.veggix.getThumbnail(m.path,m.type);
   if(t){thumbUrls.set(m.path,t);renderMedia();updateClipThumbs()}
  }
  if(needsProxy(m)&&!proxyUrls.has(m.path)){
   msg('Creating preview proxy: '+m.name+' ...');
   const p=await window.veggix.createProxy(m.path);
   if(p){proxyUrls.set(m.path,p);msg('Preview proxy ready: '+m.name)}
  }
 }catch(e){try{window.veggix.log('warn','prepareMedia failed: '+e)}catch(_){}}
 finally{mediaPrep.delete(m.path)}
}
function prepareAllMedia(){state.media.forEach(m=>{prepareMedia(m)})}
async function clearMediaCache(){
 const s=await window.veggix.cacheStats();
 if(!confirm('Delete cached thumbnails, waveforms and preview proxies ('+(s.bytes/1048576).toFixed(0)+' MB)? They will be regenerated when needed.'))return;
 await window.veggix.clearCache();
 proxyUrls.clear();thumbUrls.clear();renderMedia();prepareAllMedia();msg('Cache cleared');
}
async function importMedia(){let arr=await window.veggix.openMedia();if(!arr.length)return;snapshot();for(const m of arr){if(state.media.some(x=>x.path===m.path))continue;let k=kind(m),meta=await window.veggix.probeMedia(m.path);state.media.push({...m,type:k,duration:meta?.format?.duration?Number(meta.format.duration):k==='image'?5:30,meta});}render();msg(`Imported ${arr.length} media file(s)`);prepareAllMedia()}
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
function addClip(m,trackId,start=state.playhead){
 const track=state.tracks.find(t=>t.id===trackId);
 if(!m||!track)return false;
 const compatible=track.type==='audio'
  ? m.type==='audio'
  : track.type==='video'
   ? ['video','image','color'].includes(m.type)
   : track.type===m.type;
 if(!compatible){
  msg(m.type==='audio'?'Drop audio onto an audio track.':'Drop video or images onto a video track.');
  return false;
 }
 snapshot();
 state.clips.push({id:crypto.randomUUID(),mediaPath:m.path,name:m.name,type:m.type,color:m.color||null,trackId,start:snapTime(Math.max(0,start),0.12),duration:m.duration||5,sourceIn:0,volume:1,brightness:0,contrast:1,saturation:1,sharpen:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none'});
 state.selected=state.clips.at(-1).id;
 render();
 return true;
}
// ---- Thumbnail at the start of every video / image clip on the timeline ----
const clipThumbUrls=new Map(),clipThumbPending=new Set();
function clipThumbTime(c){
 if(c.type!=='video')return 0;
 const speed=Number(c.speed)>0?Number(c.speed):1;
 const sourceIn=Number(c.sourceIn)||0;
 // A reversed clip starts from the end of its source range.
 // (at least 0.1 s, the very first frame of a file is often black)
 return Math.max(0.1,c.reverse?sourceIn+(Number(c.duration)||0)*speed-0.1:sourceIn);
}
function clipThumbKey(c){return c.mediaPath+'|'+(Math.round(clipThumbTime(c)*10)/10)}
function clipThumbMarkup(c){
 if(c.type!=='video'&&c.type!=='image')return '';
 return '<img class="clip-thumb" alt="" draggable="false">';
}
function updateClipThumbs(){
 for(const c of state.clips){
  if(c.type!=='video'&&c.type!=='image')continue;
  const img=document.querySelector('.clip[data-id="'+c.id+'"] .clip-thumb');
  if(!img)continue;
  const url=clipThumbUrls.get(clipThumbKey(c))||thumbUrls.get(c.mediaPath)||'';
  if(url&&img.getAttribute('src')!==url)img.src=url;
 }
}
let clipThumbTimer=null;
function requestClipThumbnails(){
 updateClipThumbs();
 clearTimeout(clipThumbTimer);
 // wait until trimming / dragging stops, so only the final frame is requested
 clipThumbTimer=setTimeout(()=>{
  for(const c of state.clips){
   if(c.type!=='video'||!c.mediaPath)continue;
   const key=clipThumbKey(c);
   if(clipThumbUrls.has(key)||clipThumbPending.has(key))continue;
   clipThumbPending.add(key);
   const time=clipThumbTime(c),path=c.mediaPath;
   window.veggix.getThumbnail(path,'video',time).then(url=>{
    if(url){clipThumbUrls.set(key,url);updateClipThumbs()}
   }).catch(()=>{}).finally(()=>clipThumbPending.delete(key));
  }
 },250);
}

function renderMedia(){let q=$('#media-search').value.toLowerCase(),f=$('#media-filter').value;let list=state.media.filter(m=>(m.name.toLowerCase().includes(q))&&(f==='all'||m.type===f));$('#media-list').innerHTML=list.length?list.map(m=>`<div class="media-item" draggable="true" data-path="${esc(m.path)}">${thumbUrls.has(m.path)?`<img class="media-thumb" src="${esc(thumbUrls.get(m.path))}" alt="" draggable="false">`:`<div class="media-icon">${m.type==='video'?'▶':m.type==='audio'?'♫':m.type==='color'?'■':'▧'}</div>`}<div style="min-width:0"><div class="media-name">${esc(m.name)}</div><div class="media-meta">${m.type.toUpperCase()} · ${m.duration.toFixed(1)}s</div></div></div>`).join(''):'<div class="empty">No matching media.</div>';$('#media-count').textContent=`${state.media.length} files`;document.querySelectorAll('.media-item').forEach(el=>{el.addEventListener('dragstart',e=>{e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('media-path',el.dataset.path);e.dataTransfer.setData('text/plain',el.dataset.path)});el.addEventListener('dblclick',()=>{let m=state.media.find(x=>x.path===el.dataset.path);if(m)addClip(m,m.type==='audio'?2:0)})})}
function timelineSnapStep(){
 const z=state.zoom;
 return z>=300?.01:z>=180?.05:z>=100?.25:.5;
}
function snapTime(t, threshold=0.12, excludeId=null) {
 const pixelsPerSecond=Math.max(1,pxPerSec());
 const fps=frameRate();
 // Clip edges and the playhead attract within about 5 px (at most 0.12 s, at least half a frame).
 const targetLimit=Math.max(0.5/fps,Math.min(5/pixelsPerSecond,0.12));
 let best=t, bestDistance=Infinity;
 const candidates=[state.playhead];
 for(const clip of state.clips){
  if(clip.id===excludeId)continue;
  candidates.push(clip.start,clip.start+clip.duration);
 }
 for(const time of candidates){
  if(!Number.isFinite(time))continue;
  const distance=Math.abs(t-time);
  if(distance<=targetLimit&&distance<bestDistance-1e-9){best=time;bestDistance=distance}
 }
 if(bestDistance<Infinity)return best;
 // zoomed in far enough, plain positions are whole frames
 if(pixelsPerSecond>=4*fps)return Math.round(t*fps)/fps;
 return t;
}
function createSnapLock(excludeId=null) {
 let locked=null;

 return {
  reset(){ locked=null; },

  snap(baseTime, offsets=[0], disabled=false) {
   if(disabled){
    locked=null;
    return {time:baseTime,snapped:false};
   }

   const pixelsPerSecond=Math.max(1,pxPerSec());
   // Gentle magnet: catches within about 5 px (never more than 0.12 s, never less than half a frame,
   // so that an edge is still caught when the timeline is zoomed in a lot) and lets go after about 8 px.
   const fps=frameRate();
   const acquireDistance=Math.max(0.5/fps,Math.min(5/pixelsPerSecond,0.12));
   const releaseDistance=Math.max(acquireDistance*1.5,Math.min(8/pixelsPerSecond,0.2));

   if(locked){
    const anchor=baseTime+locked.offset;
    if(Math.abs(anchor-locked.time)<=releaseDistance){
     return {time:locked.time-locked.offset,snapped:true};
    }
    locked=null;
   }

   const targets=[{time:state.playhead,priority:0}];

   for(const clip of state.clips){
    if(clip.id===excludeId||(excludeId instanceof Set&&excludeId.has(clip.id)))continue;
    targets.push(
     {time:clip.start,priority:1},
     {time:clip.start+clip.duration,priority:1}
    );
   }

   // 1) edges of other clips and the playhead always win: the end of one clip meets the start of the next exactly
   let best=null;
   let bestDistance=acquireDistance+1e-9;

   for(const offset of offsets){
    const anchor=baseTime+offset;
    for(const target of targets){
     if(!Number.isFinite(target.time))continue;
     const distance=Math.abs(anchor-target.time);
     if(distance<bestDistance-1e-9||
      (Math.abs(distance-bestDistance)<=1e-9&&target.priority<(best?.priority??99))){
      bestDistance=distance;
      best={time:target.time,offset,priority:target.priority};
     }
    }
   }

   if(best){
    locked=best;
    return {time:best.time-best.offset,snapped:true};
   }

   // 2) zoomed in far enough (4 px per frame or more): positions are whole frames, so clips
   // can be placed frame by frame. This is not locked, so the clip keeps moving freely.
   if(pixelsPerSecond>=4*fps){
    const offset=offsets[0]||0;
    const frames=Math.round((baseTime+offset)*fps);
    return {time:frames/fps-offset,snapped:false};
   }

   return {time:baseTime,snapped:false};
  }
 };
}
function frameRate(){
 return Math.max(1,Math.round(Number(state.fps)||25));
}

function totalFrameCount(){
 return Math.max(0,Math.ceil(duration()*frameRate()-1e-9));
}

function currentFrameIndex(){
 const total=totalFrameCount();
 if(!total)return 0;
 return Math.max(0,Math.min(
  total-1,
  Math.floor(Math.max(0,state.playhead)*frameRate()+1e-7)
 ));
}

function seekFrame(index){
 const total=totalFrameCount();
 if(!total){
  seek(0);
  return;
 }
 const frame=Math.max(0,Math.min(total-1,Math.trunc(Number(index)||0)));
 seek(frame/frameRate());
}

function updateFrameCounter(){
 const el=$('#frame-counter');
 if(!el)return;

 const fps=frameRate();
 const total=totalFrameCount();
 const raw=currentFrameIndex();
 const frame=total?raw+1:0;

 const ff=raw%fps;
 const sec=Math.floor(raw/fps);
 const mm=Math.floor(sec/60);
 const hh=Math.floor(mm/60);
 const tc=String(hh).padStart(2,'0')+':'+
  String(mm%60).padStart(2,'0')+':'+
  String(sec%60).padStart(2,'0')+':'+
  String(ff).padStart(2,'0');

 el.textContent='FRAME '+String(frame).padStart(5,'0')+
  ' / '+String(total).padStart(5,'0')+
  '   ·   '+fps+' FPS   ·   '+tc;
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

const audioWaveformCache = new Map();
const audioWaveformPending = new Set();

function audioWaveformMarkup(clip) {
 if(!clip || typeof clip.mediaPath!=='string')return '';

 const peaks = audioWaveformCache.get(clip.mediaPath);
 if(!Array.isArray(peaks) || !peaks.length)return '';

 const media = state.media.find(item=>item.path===clip.mediaPath);
 const sourceDuration = Number(media?.duration)||0;
 const sourceIn = Math.max(0,Number(clip.sourceIn)||0);
 const clipDuration = Math.max(0,Number(clip.duration)||0);

 if(!sourceDuration || !clipDuration || sourceIn>=sourceDuration)return '';

 const first = Math.min(
  peaks.length-1,
  Math.floor(sourceIn/sourceDuration*peaks.length)
 );
 const last = Math.max(
  first+1,
  Math.min(peaks.length,Math.ceil(
   Math.min(sourceDuration,sourceIn+clipDuration*clipSpeed(clip))/sourceDuration*peaks.length
  ))
 );

 const visiblePeaks = peaks.slice(first,last);
 if(clip.reverse)visiblePeaks.reverse();
 const bars = visiblePeaks.map(value=>{
  const amplitude = Math.max(0,Math.min(1,Number(value)||0));
  const height = Math.max(2,Math.round(amplitude*100));
  return `<i style="height:${height}%"></i>`;
 }).join('');

 return `<div class="audio-waveform" aria-label="Audio waveform">${bars}</div>`;
}

function requestAudioWaveforms() {
 const paths = new Set(
  state.clips
   .filter(clip=>clip.type==='audio' && typeof clip.mediaPath==='string')
   .map(clip=>clip.mediaPath)
 );

 for(const mediaPath of paths) {
  if(audioWaveformCache.has(mediaPath) || audioWaveformPending.has(mediaPath)) {
   continue;
  }

  audioWaveformPending.add(mediaPath);

  window.veggix.getAudioWaveform(mediaPath)
   .then(peaks=>{
    if(!Array.isArray(peaks) || !peaks.length)return;

    audioWaveformCache.set(mediaPath,peaks);

    document.querySelectorAll('.clip.audio').forEach(element=>{
     const clip = state.clips.find(item=>item.id===element.dataset.id);

     if(
      clip &&
      clip.mediaPath===mediaPath &&
      !element.querySelector('.audio-waveform')
     ) {
      element.insertAdjacentHTML(
       'afterbegin',
       audioWaveformMarkup(clip)
      );
     }
    });
   })
   .catch(error=>{
    console.error('Audio waveform unavailable:',error);
   })
   .finally(()=>{
    audioWaveformPending.delete(mediaPath);
   });
 }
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
}$('#tracks').innerHTML=state.tracks.map(tr=>`<div class="track" data-track="${tr.id}"><div class="track-label">${tr.name}</div><div class="track-lane">${state.clips.filter(c=>c.trackId===tr.id).map(c=>`<div class="clip ${c.type} ${isSel(c.id)?'selected':''}" data-id="${c.id}" style="left:${c.start*pxPerSec()}px;width:${Math.max(18,c.duration*pxPerSec())}px" title="${esc(c.name)}">${clipThumbMarkup(c)}<span class="clip-title">${esc(c.name)}</span><small>${c.duration.toFixed(2)} sec${speedLabel(c)?' · '+speedLabel(c):''}</small>${c.type==='audio'?audioWaveformMarkup(c):''}${(Array.isArray(c.keyframes)?c.keyframes:[]).map(k=>{const t=Math.max(0,Math.min(Number(c.duration)||0,Number(k.time)||0));const pct=Number(c.duration)>0?t/Number(c.duration)*100:0;return '<i class="keyframe-diamond kf-'+String(k.property).replace(/[^a-zA-Z0-9_-]/g,'')+'" data-property="'+esc(k.property)+'" data-time="'+t.toFixed(3)+'" title="'+esc(k.property)+' · '+t.toFixed(2)+' s" style="left:'+pct+'%"></i>'}).join('')}<i class="trim-handle trim-left" data-edge="left"></i><i class="trim-handle trim-right" data-edge="right"></i></div>`).join('')}</div></div>`).join('');requestAudioWaveforms();requestClipThumbnails();renderCrossfadeZones();document.querySelectorAll('.track').forEach(el=>{el.addEventListener('dragenter',e=>e.preventDefault());el.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';});el.addEventListener('drop',e=>{e.preventDefault();e.stopPropagation();const path=e.dataTransfer.getData('media-path')||e.dataTransfer.getData('text/plain');const m=state.media.find(x=>x.path===path);if(m){const r=el.querySelector('.track-lane').getBoundingClientRect();const start=Math.max(0,(e.clientX-r.left)/pxPerSec());addClip(m,Number(el.dataset.track),start);}})});document.querySelectorAll('.clip').forEach(el=>{
 el.addEventListener('click',e=>{if(e.ctrlKey||e.metaKey)return;if(!isSel(el.dataset.id))setSelection([el.dataset.id])});
 el.querySelectorAll('.keyframe-diamond').forEach(diamond=>{
  diamond.addEventListener('click',e=>{
   e.preventDefault();
   e.stopPropagation();
   const clip=state.clips.find(c=>c.id===el.dataset.id);
   if(!clip)return;
   const property=diamond.dataset.property;
   const time=Number(diamond.dataset.time);
   if(!Number.isFinite(time))return;
   state.selected=clip.id;
   seek(Number(clip.start)+time);
   renderInspector();
   const propertySelect=$('#kf-property');
   if(propertySelect&&property){
    propertySelect.value=property;
    propertySelect.dispatchEvent(new Event('change',{bubbles:true}));
   }
   $('#selection-label').textContent=clip.name;
   document.querySelectorAll('.clip').forEach(n=>n.classList.toggle('selected',n.dataset.id===clip.id));
  });
 });
 el.addEventListener('dblclick',()=>seekClip(el.dataset.id));
 el.addEventListener('pointerdown',e=>{
  if(e.target.closest('.trim-handle,.keyframe-diamond')) return;
  const clip=state.clips.find(c=>c.id===el.dataset.id); if(!clip)return;
  if(e.ctrlKey||e.metaKey){toggleSelect(clip.id);return}
  if(!isSel(clip.id))setSelection([clip.id]);
  const group=selIds().length>1?selClips():null;
  const groupStarts=group?new Map(group.map(c=>[c.id,c.start])):null;
  const x0=e.clientX, y0=e.clientY, start0=clip.start;
  let moved=false, saved=false;
  const snapLock=createSnapLock(group?new Set(group.map(c=>c.id)):clip.id);
  el.setPointerCapture(e.pointerId);
  const move=ev=>{
   const delta=(ev.clientX-x0)/pxPerSec();
   const verticalDelta=ev.clientY-y0;
   if(!moved && Math.abs(delta)<0.035 && Math.abs(verticalDelta)<8)return;
   if(!saved){snapshot();saved=true;} moved=true;
   if(group){
    const minStart=Math.min(...group.map(c=>groupStarts.get(c.id)));
    const snapped=snapLock.snap(Math.max(0,start0+Math.max(-minStart,delta)),[0,clip.duration],ev.shiftKey);
    $('#playhead').classList.toggle('snapped',snapped.snapped);
    const d=Math.max(-minStart,snapped.time-start0);
    group.forEach(c=>{
     c.start=groupStarts.get(c.id)+d;
     const node=document.querySelector('.clip[data-id="'+c.id+'"]');
     if(node)node.style.left=(c.start*pxPerSec())+'px';
    });
    return;
   }
   const rawProposed=Math.max(0,start0+delta);
   const snapResult=snapLock.snap(rawProposed,[0,clip.duration],ev.shiftKey);
   let proposed=Math.max(0,snapResult.time);
   $('#playhead').classList.toggle('snapped',snapResult.snapped);
   clip.start=proposed;

   const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.track');
   if(target){
    const targetTrack=state.tracks.find(t=>t.id===Number(target.dataset.track));
    const requiredType=clip.type==='audio'?'audio':clip.type==='text'?'text':'video';
    if(targetTrack && targetTrack.type===requiredType){
     clip.trackId=targetTrack.id;
    }
   }

   el.style.left=(clip.start*pxPerSec())+'px';
  };
  const up=()=>{
   el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);$('#playhead').classList.remove('snapped');
   if(moved){render();msg(group?group.length+' clips moved':'Clip moved')}
   else setSelection([clip.id]);
  };
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',up,{once:true});
 });
 el.querySelectorAll('.trim-handle').forEach(handle=>handle.addEventListener('pointerdown',e=>{
  e.stopPropagation();e.preventDefault();const clip=state.clips.find(c=>c.id===el.dataset.id);if(!clip)return;
  snapshot();const x0=e.clientX,start0=clip.start,dur0=clip.duration,in0=clip.sourceIn,edge=handle.dataset.edge;
  const snapLock=createSnapLock(clip.id);
  handle.setPointerCapture(e.pointerId);
  const move=ev=>{
   const delta=(ev.clientX-x0)/pxPerSec();
   if(edge==='right'){
    const rawEnd=start0+dur0+delta;
    const snapResult=snapLock.snap(rawEnd,[0],ev.shiftKey);
    let newDur=Math.max(.05,snapResult.time-start0);
    if(clip.reverse){
     // Reversed clips play from the end of the source range, so the right edge moves sourceIn.
     const sp=clipSpeed(clip);
     newDur=Math.min(newDur,dur0+in0/sp);
     clip.sourceIn=Math.max(0,in0+(dur0-newDur)*sp);
    }
    clip.duration=newDur;
    $('#playhead').classList.toggle('snapped',snapResult.snapped);
   }else{
    const rawStart=Math.max(0,start0+delta);
    const snapResult=snapLock.snap(rawStart,[0],ev.shiftKey);
    const newStart=Math.max(0,Math.min(start0+dur0-.05,snapResult.time));
    const shift=newStart-start0;
    clip.start=newStart;
    clip.sourceIn=clip.reverse?in0:Math.max(0,in0+shift*clipSpeed(clip));
    clip.duration=dur0-shift;
    $('#playhead').classList.toggle('snapped',snapResult.snapped);
   }
   el.style.left=(clip.start*pxPerSec())+'px';
   el.style.width=Math.max(18,clip.duration*pxPerSec())+'px';
  };
  const up=()=>{
   handle.removeEventListener('pointermove',move);
   handle.removeEventListener('pointerup',up);
   $('#playhead').classList.remove('snapped');
   render();
   msg('Clip trimmed');
  };
  handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up,{once:true});
 }));
 });let x=75+state.playhead*pxPerSec();$('#playhead').style.left=x+'px';updateRangeOverlay();
const scroll=$('#timeline-scroll');
if(scroll&&(revealPlayhead||state.playing)){
 const margin=90;
 if(x>scroll.scrollLeft+scroll.clientWidth-margin){
  scroll.scrollLeft=Math.max(0,x-scroll.clientWidth+margin);
 }else if(x<scroll.scrollLeft+margin){
  scroll.scrollLeft=Math.max(0,x-margin);
 }
}
$('#cursor-time').textContent=fmt(state.playhead);$('#preview-time').textContent=fmt(state.playhead);updateFrameCounter();
$('#marker-count').textContent=`${state.markers.length} markers`;
$('#marker-list').innerHTML=state.markers.length?state.markers.map((m,i)=>`<button class="marker-chip" data-marker="${i}">${esc(m.name)} · ${fmt(m.time)}</button>`).join(''):'No markers';
document.querySelectorAll('[data-marker]').forEach(b=>b.onclick=()=>seek(state.markers[Number(b.dataset.marker)].time));
$('#duration-label').textContent=fmt(duration()).slice(3,8);const secInput=$('#playhead-seconds');if(secInput){secInput.max=String(Math.ceil(duration()));if(document.activeElement!==secInput)secInput.value=String(Math.floor(state.playhead))}}
function renderInspector(){
 const c=state.clips.find(x=>x.id===state.selected);
 $('#selection-label').textContent=selIds().length>1?selIds().length+' clips selected':(c?c.name:'No clip selected');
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
 if(c.type==='video'||c.type==='audio'){
  out+='<div class="prop-row"><div class="prop"><label>Speed (×)</label><input id="p-speed" type="number" list="speed-presets" min="0.25" max="4" step="0.05" value="'+clipSpeed(c)+'"><datalist id="speed-presets"><option value="0.25"><option value="0.5"><option value="0.75"><option value="1"><option value="1.5"><option value="2"><option value="3"><option value="4"></datalist></div>';
  out+='<div class="prop"><label>Reverse</label><label class="tool-check"><input id="p-reverse" type="checkbox" '+(c.reverse?'checked':'')+'> Play backwards</label></div></div>';
  if(c.reverse)out+='<div class="inspector-note">Reverse preview is choppy; export and Render Preview are smooth (max 10 s per video clip).</div>';
 }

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
  out+='<div class="prop"><label>Sharpen · '+val('sharpen').toFixed(2)+'</label><input id="p-sharpen" type="range" min="0" max="5" step=".05" value="'+val('sharpen')+'"></div>';
  out+='<div class="prop"><label>Vignette · '+Math.round(val('vignette'))+'%</label><input id="p-vignette" type="range" min="0" max="100" step="1" value="'+val('vignette')+'"></div>';
  out+='<div class="prop-row"><label class="check-prop"><input id="p-grayscale" type="checkbox" '+(val('grayscale')?'checked':'')+'> Grayscale</label><label class="check-prop"><input id="p-sepia" type="checkbox" '+(val('sepia')?'checked':'')+'> Sepia</label></div>';
  out+='<div class="inspector-section">TRANSITIONS</div>';
  out+='<div class="prop"><label>Transition</label><select id="p-transition"><option value="none" '+(!c.transition||c.transition==='none'?'selected':'')+'>None</option><option value="dissolve" '+(c.transition==='dissolve'?'selected':'')+'>Dissolve</option><option value="crossfade" '+(c.transition==='crossfade'?'selected':'')+'>Crossfade (layer overlap)</option></select></div>';
  out+='<div class="prop"><label>Fade In · '+val('fadeIn').toFixed(2)+' sec</label><input id="p-fadein" type="range" min="0" max="5" step=".05" value="'+val('fadeIn')+'"></div>';
  out+='<div class="prop"><label>Fade Out · '+val('fadeOut').toFixed(2)+' sec</label><input id="p-fadeout" type="range" min="0" max="5" step=".05" value="'+val('fadeOut')+'"></div>';
 }

 if(c.type==='text'){
  out+='<div class="inspector-section">TITLE CONTENT</div>';
  out+='<div class="prop"><label>Text</label><textarea id="p-text" rows="4">'+esc(c.text||'')+'</textarea></div>';
  out+='<div class="prop"><label>Font family</label><input id="p-font" value="'+esc(c.fontFamily||'DejaVu Sans')+'"></div>';
  out+='<div class="prop-row"><div class="prop"><label>Font size (px)</label><input id="p-fontsize" type="number" min="8" max="500" value="'+val('fontSize',64)+'"></div>';
  out+='<div class="prop"><label>Text color</label><input id="p-fontcolor" type="color" value="'+esc(c.fontColor||'#ffffff')+'"></div></div>';
  out+='<div class="prop"><label>Alignment</label><select id="p-textalign"><option value="left" '+(c.textAlign==='left'?'selected':'')+'>Left</option><option value="center" '+(!c.textAlign||c.textAlign==='center'?'selected':'')+'>Center</option><option value="right" '+(c.textAlign==='right'?'selected':'')+'>Right</option></select></div>';
  out+='<div class="inspector-section">POSITION</div>';
  out+='<div class="prop-row"><div class="prop"><label>Horizontal · '+val('textX',50)+'%</label><input id="p-textx" type="range" min="0" max="100" step="1" value="'+val('textX',50)+'"></div>';
  out+='<div class="prop"><label>Vertical · '+val('textY',50)+'%</label><input id="p-texty" type="range" min="0" max="100" step="1" value="'+val('textY',50)+'"></div></div>';
  out+='<div class="inspector-section">TEXT STYLE</div>';
  out+='<div class="prop-row"><label class="check-prop"><input id="p-bold" type="checkbox" '+(c.bold?'checked':'')+'> Bold</label><label class="check-prop"><input id="p-shadow" type="checkbox" '+(c.shadow?'checked':'')+'> Shadow</label></div>';
  out+='<div class="prop-row"><div class="prop"><label>Outline width</label><input id="p-outlinewidth" type="number" min="0" max="20" step="1" value="'+val('outlineWidth')+'"></div>';
  out+='<div class="prop"><label>Outline color</label><input id="p-outlinecolor" type="color" value="'+esc(c.outlineColor||'#000000')+'"></div></div>';
  out+='<div class="inspector-section">BACKGROUND</div>';
  out+='<div class="prop-row"><label class="check-prop"><input id="p-background" type="checkbox" '+(c.background?'checked':'')+'> Background box</label>';
  out+='<div class="prop"><label>Background color</label><input id="p-backgroundcolor" type="color" value="'+esc(c.backgroundColor||'#000000')+'"></div></div>';
  out+='<div class="inspector-section">TITLE FADES</div>';
  out+='<div class="prop"><label>Fade In · '+val('fadeIn').toFixed(2)+' sec</label><input id="p-fadein" type="range" min="0" max="5" step=".05" value="'+val('fadeIn')+'"></div>';
  out+='<div class="prop"><label>Fade Out · '+val('fadeOut').toFixed(2)+' sec</label><input id="p-fadeout" type="range" min="0" max="5" step=".05" value="'+val('fadeOut')+'"></div>';
 }

 if(c.type==='video'||c.type==='image'){
  const pct=v=>Math.round(v*100)/100;
  const scx=clipStatic(c,'scaleX',1),scy=clipStatic(c,'scaleY',1);
  const ni=(id,label,value,min,max,step)=>'<div class="prop"><label>'+label+'</label><input id="'+id+'" type="number" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></div>';
  out+='<div class="inspector-section">TRANSFORM</div>';
  out+='<div class="prop-row">'+ni('p-posx','Position X (%)',pct(clipStatic(c,'positionX',50)),-300,400,1)+ni('p-posy','Position Y (%)',pct(clipStatic(c,'positionY',50)),-300,400,1)+'</div>';
  out+='<div class="prop-row">'+ni('p-scalex','Scale X (%)',pct(scx*100),5,400,1)+ni('p-scaley','Scale Y (%)',pct(scy*100),5,400,1)+'</div>';
  out+='<div class="prop-row"><label class="check-prop"><input id="p-scalelock" type="checkbox" '+(Math.abs(scx-scy)<1e-6?'checked':'')+'> Keep proportions</label></div>';
  out+='<div class="prop-row">'+ni('p-rotation','Rotation (°)',pct(clipStatic(c,'rotation',0)),-360,360,1)+'<div class="prop"><label>Flip</label><label class="tool-check"><input id="p-fliph" type="checkbox" '+(c.flipH?'checked':'')+'> Horizontal</label><label class="tool-check"><input id="p-flipv" type="checkbox" '+(c.flipV?'checked':'')+'> Vertical</label></div></div>';
  out+='<div class="inspector-section">CROP (% of picture)</div>';
  out+='<div class="prop-row">'+ni('p-crop-l','Left',pct(clipStatic(c,'cropLeft',0)),0,95,1)+ni('p-crop-r','Right',pct(clipStatic(c,'cropRight',0)),0,95,1)+'</div>';
  out+='<div class="prop-row">'+ni('p-crop-t','Top',pct(clipStatic(c,'cropTop',0)),0,95,1)+ni('p-crop-b','Bottom',pct(clipStatic(c,'cropBottom',0)),0,95,1)+'</div>';
  out+='<div class="inspector-actions"><button id="p-transform-reset" type="button">Reset transform</button></div>';
  out+='<div class="inspector-note">Crop needs the FFmpeg renderer. Animate position and scale with keyframes below.</div>';
 }

 if(['video','image','audio','text'].includes(c.type)){
  const properties=c.type==='audio'
   ?[{id:'volume',name:'Volume'}]
   :c.type==='text'
   ?[{id:'positionX',name:'Position X'},{id:'positionY',name:'Position Y'},{id:'opacity',name:'Opacity'}]
   :[
    {id:'positionX',name:'Position X'},
    {id:'positionY',name:'Position Y'},
    {id:'scaleX',name:'Scale X'},
    {id:'scaleY',name:'Scale Y'},
    {id:'opacity',name:'Opacity'},
    {id:'volume',name:'Volume'},
    {id:'brightness',name:'Brightness'},
    {id:'contrast',name:'Contrast'},
    {id:'saturation',name:'Saturation'}
   ];
  const options=properties.map(p=>'<option value="'+p.id+'">'+p.name+'</option>').join('');
  out+='<div class="inspector-section">KEYFRAME ANIMATION</div>';
  out+='<div class="prop"><label>Animated property</label><select id="kf-property">'+options+'</select></div>';
  out+='<div class="prop"><label>Value at playhead</label><input id="kf-value" type="number" step="0.01" value="1"></div>';
  out+='<div class="inspector-actions"><button id="kf-add" type="button">＋ Add / Update</button><button id="kf-remove" type="button">Remove</button></div>';
  out+='<div class="inspector-actions"><button id="kf-prev" type="button">◀ Previous</button><button id="kf-next" type="button">Next ▶</button></div>';
  out+='<div id="kf-status" class="prop" style="margin-top:8px">No keyframes</div>';
  if(c.type==='text')out+='<div class="inspector-note">Position keyframes override the Horizontal and Vertical sliders. Values are percent of the frame (50 = center).</div>';
 }

 out+='<div class="inspector-actions"><button id="p-delete" type="button">Delete clip</button></div>';
 if(c.type!=='text')out+='<div class="prop" style="margin-top:18px"><label>Media file</label><span>'+esc(c.mediaPath||'')+'</span></div>';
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
 const speedInput=$('#p-speed');
 if(speedInput){
  speedInput.addEventListener('focus',beginEdit);
  speedInput.addEventListener('change',()=>{
   beginEdit();
   const old=clipSpeed(c);
   let n=Number(speedInput.value);
   n=Number.isFinite(n)&&n>0?Math.min(4,Math.max(0.25,n)):1;
   c.speed=n;
   // Keep the same piece of source: slower speed makes the clip longer, faster makes it shorter.
   c.duration=Math.max(.05,c.duration*old/n);
   endEdit();refreshTimeline();renderInspector();
   msg('Speed '+n+'×');
   try{window.veggix.log('info','Speed set to '+n+' on clip '+c.name+', duration now '+c.duration.toFixed(2)+' s')}catch(_){}
  });
 }
 // ---- Transform inputs ----
 const TF_KEYS=['positionX','positionY','scaleX','scaleY','rotation','flipH','flipV','cropLeft','cropRight','cropTop','cropBottom'];
 const bindTf=(id,apply,{refresh=true}={})=>{
  const el=$('#'+id);if(!el)return;
  el.addEventListener('focus',beginEdit);
  el.addEventListener('change',()=>{
   beginEdit();
   apply(el);
   endEdit();
   if(refresh)refreshTimeline();
  });
 };
 const numVal=(el,min,max,def)=>{const n=Number(el.value);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):def};
 bindTf('p-posx',el=>{c.positionX=numVal(el,-300,400,50)});
 bindTf('p-posy',el=>{c.positionY=numVal(el,-300,400,50)});
 const scaleChanged=(axis)=>el=>{
  const v=numVal(el,5,400,100)/100;
  const lock=$('#p-scalelock');
  if(lock&&lock.checked){
   c.scaleX=v;c.scaleY=v;
   $('#p-scalex').value=v*100;$('#p-scaley').value=v*100;
  }else c[axis]=v;
 };
 bindTf('p-scalex',scaleChanged('scaleX'));
 bindTf('p-scaley',scaleChanged('scaleY'));
 bindTf('p-scalelock',el=>{if(el.checked){const v=clipStatic(c,'scaleX',1);c.scaleX=v;c.scaleY=v;$('#p-scaley').value=v*100}});
 bindTf('p-rotation',el=>{c.rotation=numVal(el,-360,360,0)});
 bindTf('p-fliph',el=>{c.flipH=el.checked});
 bindTf('p-flipv',el=>{c.flipV=el.checked});
 [['p-crop-l','cropLeft'],['p-crop-r','cropRight'],['p-crop-t','cropTop'],['p-crop-b','cropBottom']].forEach(([id,key])=>{
  bindTf(id,el=>{
   c[key]=numVal(el,0,95,0);
   // zbir suprotnih ivica ne sme preći 95%
   const pair=key==='cropLeft'?'cropRight':key==='cropRight'?'cropLeft':key==='cropTop'?'cropBottom':'cropTop';
   if(clipStatic(c,key,0)+clipStatic(c,pair,0)>95){
    c[pair]=95-clipStatic(c,key,0);
    const other=document.getElementById({cropLeft:'p-crop-l',cropRight:'p-crop-r',cropTop:'p-crop-t',cropBottom:'p-crop-b'}[pair]);
    if(other)other.value=c[pair];
   }
  });
 });
 const tfReset=$('#p-transform-reset');
 if(tfReset)tfReset.addEventListener('click',()=>{
  snapshot();
  TF_KEYS.forEach(k=>{delete c[k]});
  refreshTimeline();renderInspector();
  msg('Transform reset');
 });

 const reverseInput=$('#p-reverse');
 if(reverseInput){
  reverseInput.addEventListener('change',()=>{
   beginEdit();
   c.reverse=reverseInput.checked;
   endEdit();refreshTimeline();renderInspector();
   msg(c.reverse?'Reverse on':'Reverse off');
  });
 }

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
 bindRange('p-sharpen','sharpen',v=>'Sharpen · '+v.toFixed(2));
 bindRange('p-vignette','vignette',v=>'Vignette · '+Math.round(v)+'%');
 bindRange('p-fadein','fadeIn',v=>'Fade In · '+v.toFixed(2)+' sec');
 bindRange('p-fadeout','fadeOut',v=>'Fade Out · '+v.toFixed(2)+' sec');
 bindRange('p-audio-fadein','audioFadeIn',v=>'Audio Fade In · '+v.toFixed(2)+' sec');
 bindRange('p-audio-fadeout','audioFadeOut',v=>'Audio Fade Out · '+v.toFixed(2)+' sec');
 bindRange('p-textx','textX',v=>'Horizontal · '+Math.round(v)+'%');
 bindRange('p-texty','textY',v=>'Vertical · '+Math.round(v)+'%');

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

 if(c.type==='text'){
  const bindText=(id,key)=>{
   const el=$('#'+id);if(!el)return;
   el.addEventListener('focus',beginEdit);
   el.addEventListener('input',()=>{
    beginEdit();c[key]=el.value;refreshPreview();
   });
   el.addEventListener('change',()=>{
    beginEdit();c[key]=el.value;endEdit();refreshPreview();
   });
  };
  bindText('p-text','text');
  bindText('p-font','fontFamily');

  const bindTextNumber=(id,key,min,max)=>{
   const el=$('#'+id);if(!el)return;
   el.addEventListener('focus',beginEdit);
   el.addEventListener('change',()=>{
    beginEdit();
    const n=Number(el.value);
    c[key]=Math.max(min,Math.min(max,Number.isFinite(n)?n:min));
    el.value=c[key];
    endEdit();refreshPreview();
   });
  };
  bindTextNumber('p-fontsize','fontSize',8,500);
  bindTextNumber('p-outlinewidth','outlineWidth',0,20);

  const bindTextColor=(id,key)=>{
   const el=$('#'+id);if(!el)return;
   el.addEventListener('focus',beginEdit);
   el.addEventListener('input',()=>{
    beginEdit();c[key]=el.value;refreshPreview();
   });
   el.addEventListener('change',()=>{
    beginEdit();c[key]=el.value;endEdit();refreshPreview();
   });
  };
  bindTextColor('p-fontcolor','fontColor');
  bindTextColor('p-outlinecolor','outlineColor');
  bindTextColor('p-backgroundcolor','backgroundColor');

  const align=$('#p-textalign');
  align.addEventListener('focus',beginEdit);
  align.addEventListener('change',()=>{
   beginEdit();c.textAlign=align.value;endEdit();refreshPreview();
  });

  ['p-bold','p-shadow','p-background'].forEach(id=>{
   const el=$('#'+id);if(!el)return;
   el.addEventListener('change',()=>{
    beginEdit();
    const key={ 'p-bold':'bold','p-shadow':'shadow','p-background':'background' }[id];
    c[key]=el.checked;
    endEdit();refreshPreview();
   });
  });
 }

 const kfProperty=$('#kf-property');
 if(kfProperty){
  const kfValue=$('#kf-value');
  const kfStatus=$('#kf-status');
  let selectedKeyframeIndex=-1;

  const currentProperty=()=>kfProperty.value;
  const currentTime=()=>Math.max(0,state.playhead-Number(c.start||0));
  const framesForProperty=()=> (c.keyframes||[])
   .map((frame,index)=>({...frame,index}))
   .filter(frame=>frame.property===currentProperty())
   .sort((a,b)=>Number(a.time)-Number(b.time));

  function refreshKeyframes(){
   const frames=framesForProperty();
   const t=currentTime();
   const fallback={
    positionX:c.type==='text'?clipStatic(c,'textX',50):clipStatic(c,'positionX',50),positionY:c.type==='text'?clipStatic(c,'textY',50):clipStatic(c,'positionY',50),
    scaleX:clipStatic(c,'scaleX',1),scaleY:clipStatic(c,'scaleY',1),
    opacity:1,volume:1,brightness:0,contrast:1,saturation:1
   }[currentProperty()]??0;

   kfValue.value=keyframeValue(c,currentProperty(),fallback).toFixed(2);
   const selected=selectedKeyframeIndex>=0?(c.keyframes||[])[selectedKeyframeIndex]:null;
   kfStatus.textContent='Clip time: '+t.toFixed(2)+' s · '+frames.length+' keyframe(s)'+
    (selected?' · Selected: '+Number(selected.time).toFixed(2)+' s':'');
  }

  kfProperty.addEventListener('change',()=>{
   selectedKeyframeIndex=-1;
   refreshKeyframes();
  });

  $('#kf-add').addEventListener('click',()=>{
   const property=currentProperty();
   const time=Number(currentTime().toFixed(3));
   let value=Number(kfValue.value);
   if(!Number.isFinite(value)){msg('Enter a valid keyframe value');return}

   if(property==='opacity'){
    if(value>1&&value<=100)value/=100;
    value=Math.max(0,Math.min(1,value));
    kfValue.value=value.toFixed(2);
   }

   snapshot();
   if(!Array.isArray(c.keyframes))c.keyframes=[];
   let index=c.keyframes.findIndex(k=>k.property===property&&Math.abs(Number(k.time)-time)<.02);
   const frame={property,time,value};
   if(index>=0)c.keyframes[index]=frame;
   else{
    c.keyframes.push(frame);
    index=c.keyframes.length-1;
   }
   c.keyframes.sort((a,b)=>a.property.localeCompare(b.property)||a.time-b.time);
   selectedKeyframeIndex=c.keyframes.findIndex(k=>k.property===property&&Math.abs(Number(k.time)-time)<.001);
   refreshKeyframes();
   previewAtPlayhead();
   msg('Keyframe saved');
  });

  $('#kf-remove').addEventListener('click',()=>{
   const frames=framesForProperty();
   if(!frames.length){msg('No keyframe to remove');return}
   let target=frames.find(f=>f.index===selectedKeyframeIndex);
   if(!target){
    target=frames.reduce((best,f)=>Math.abs(Number(f.time)-currentTime())<Math.abs(Number(best.time)-currentTime())?f:best,frames[0]);
   }
   snapshot();
   c.keyframes.splice(target.index,1);
   selectedKeyframeIndex=-1;
   refreshKeyframes();
   previewAtPlayhead();
   msg('Keyframe removed');
  });

  function navigateKeyframe(direction){
   const frames=framesForProperty();
   if(!frames.length){msg('No keyframes for this property');return}
   const t=currentTime();
   const target=direction>0
    ?frames.find(f=>Number(f.time)>t+.02)
    :[...frames].reverse().find(f=>Number(f.time)<t-.02);
   if(!target){msg(direction>0?'Last keyframe reached':'First keyframe reached');return}
   seek(Number(c.start)+Number(target.time));
   selectedKeyframeIndex=target.index;
   refreshKeyframes();
  }

  $('#kf-prev').addEventListener('click',()=>navigateKeyframe(-1));
  $('#kf-next').addEventListener('click',()=>navigateKeyframe(1));
  refreshKeyframes();
 }

 $('#p-delete').onclick=deleteSelected;
}

/* VEGGIX VEGAS 0.6.0 — RENDER PREVIEW */
let renderPreviewBusy=false;
let renderPreviewReady=false;
let renderPreviewActive=false;
let renderPreviewUrl=null;
let renderPreviewFingerprint=null;
// Part of the timeline covered by the current rendered preview (null = the whole project).
let renderPreviewRange=null;
state.range=null; // selected range {start,end} in seconds; Render Preview renders only this part

function previewRangeBounds(){
 const r=state.range;
 if(!r)return null;
 const total=duration();
 const start=Math.max(0,Math.min(total,Math.min(r.start,r.end)));
 const end=Math.max(0,Math.min(total,Math.max(r.start,r.end)));
 return end-start>=0.05?{start,end}:null;
}
const renderPreviewOffset=()=>renderPreviewRange?renderPreviewRange.start:0;
const renderPreviewEnd=()=>renderPreviewRange?renderPreviewRange.end:duration();

function currentTimelineFingerprint(){
 return JSON.stringify({
  range:previewRangeBounds(),
  clips:state.clips,
  tracks:state.tracks,
  media:state.media.map(m=>({path:m.path,type:m.type})),
  fps:Number($('#fps').value),
  resolution:$('#resolution').value
 });
}

function idleRenderPreviewLabel(){
 return previewRangeBounds()?'Render Range Preview':'Render Preview';
}

function setRenderPreviewButton(label,disabled=false,status='idle'){
 const button=$('#render-preview-btn');
 if(!button)return;
 button.textContent=label;
 button.disabled=disabled;
 button.dataset.state=status;
}

function pauseTimelineAudio(){
 for(const player of timelineAudioPlayers.values())player.audio.pause();
}

function deactivateRenderPreview(){
 const frame=$('#preview-frame');
 const video=$('#render-preview-video');
 if(video)video.pause();
 if(frame)frame.classList.remove('render-preview-active');
 if(video)video.classList.remove('active');
 const titleOverlay=$('#veggix-title-overlay');
 if(titleOverlay)titleOverlay.style.display='';
 renderPreviewActive=false;
}

function syncRenderPreviewPosition(){
 if(!renderPreviewActive)return;
 const video=$('#render-preview-video');
 if(!video||video.readyState<1){
  if(video&&!video.dataset.waitingMetadata){
   video.dataset.waitingMetadata='1';
   video.addEventListener('loadedmetadata',()=>{
    delete video.dataset.waitingMetadata;
    syncRenderPreviewPosition();
   },{once:true});
  }
  return;
 }
 const maxTime=Number.isFinite(video.duration)?video.duration:renderPreviewEnd()-renderPreviewOffset();
 const target=Math.max(0,Math.min(maxTime,state.playhead-renderPreviewOffset()));
 if(Math.abs((video.currentTime||0)-target)>(0.5/frameRate())){
  try{video.currentTime=target}catch{}
 }
}

{
 const rv=document.getElementById('render-preview-video');
 // The rendered preview may only play while the editor is in the PLAYING state.
 if(rv)rv.addEventListener('play',()=>{if(!state.playing)rv.pause()});
}

function activateRenderPreview(){
 if(!renderPreviewReady||!renderPreviewUrl)return;
 if(currentTimelineFingerprint()!==renderPreviewFingerprint){
  invalidateRenderPreviewIfChanged();
  return;
 }
 const video=$('#render-preview-video');
 const frame=$('#preview-frame');
 if(!video||!frame)return;

 state.playing=false;
 lastPlaybackTick=0;
 $('#video-preview').pause();
 $('#video-preview-b').pause();
 pauseMultiPreviewVideos();
 clearMultiPreview();
 pauseTimelineAudio();

 if(video.src!==renderPreviewUrl){
  video.src=renderPreviewUrl;
  video.load();
 }
 renderPreviewActive=true;
 frame.classList.add('render-preview-active');
 video.classList.add('active');
 const titleOverlay=$('#veggix-title-overlay');
 if(titleOverlay)titleOverlay.style.display='none';
 $('#play-btn').textContent='▶';
 $('#play-state').textContent='PREVIEW READY';
 syncRenderPreviewPosition();
}

function invalidateRenderPreviewIfChanged(){
 if(!renderPreviewReady||!renderPreviewFingerprint)return false;
 if(currentTimelineFingerprint()===renderPreviewFingerprint)return false;
 const wasActive=renderPreviewActive;
 deactivateRenderPreview();
 renderPreviewReady=false;
 renderPreviewFingerprint=null;
 setRenderPreviewButton('Preview Outdated',false,'outdated');
 return wasActive;
}

async function createRenderPreview(){
 if(renderPreviewBusy)return;
 if(!state.clips.length){
  msg('Add clips to the timeline before rendering a Preview.');
  return;
 }
 if(renderPreviewReady&&currentTimelineFingerprint()===renderPreviewFingerprint){
  if(renderPreviewActive){
   deactivateRenderPreview();
   $('#play-state').textContent='READY';
   previewAtPlayhead();
  }else activateRenderPreview();
  return;
 }

 renderPreviewBusy=true;
 const fingerprint=currentTimelineFingerprint();
 const clips=JSON.parse(JSON.stringify(state.clips));
 const range=previewRangeBounds();
 setRenderPreviewButton('Rendering Preview…',true,'rendering');
 $('#play-state').textContent='RENDERING PREVIEW';

 try{
  const result=await window.veggix.renderPreview({
   clips,
   range,
   fps:Number($('#fps').value),
   resolution:$('#resolution').value
  });
  if(!result||!result.url)throw new Error('Render Preview did not return a valid video file.');
  if(currentTimelineFingerprint()!==fingerprint){
   renderPreviewReady=false;
   renderPreviewFingerprint=null;
   setRenderPreviewButton('Preview Outdated',false,'outdated');
   msg('Project changed during Preview rendering. Render it again.');
   return;
  }
  renderPreviewUrl=result.url;
  renderPreviewRange=range;
  renderPreviewFingerprint=fingerprint;
  renderPreviewReady=true;
  setRenderPreviewButton('Preview Ready',false,'ready');
  activateRenderPreview();
  msg('Render Preview completed');
 }catch(error){
  setRenderPreviewButton(idleRenderPreviewLabel(),false,'idle');
  $('#play-state').textContent='READY';
  msg('Preview render failed: '+error.message);
 }finally{
  renderPreviewBusy=false;
 }
}

function render(){const previewInvalidated=invalidateRenderPreviewIfChanged();renderMedia();renderTimeline();renderInspector();$('#project-status').textContent=state.projectName;if(previewInvalidated)previewAtPlayhead()}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let forceMediaResync=false;
// True when a preview <video> must jump to the target time. While paused (or reversed) any drift is corrected;
// while playing only a real jump is corrected, so normal playback is not interrupted.
function videoNeedsSeek(video,target,reverse){
 if(video.readyState<1)return false;
 const drift=Math.abs((video.currentTime||0)-target);
 if(drift<=0.5/frameRate())return false;
 if(video.paused||reverse)return true;
 return forceMediaResync||drift>0.4;
}
// The timeline scrolls to the playhead only when the playhead moves (seek, playback), never when
// clips are edited, so moving a clip far away does not pull the view back to the playhead.
// Zooming keeps the playhead at the same place on the screen, so the view stays focused on it.
function setTimelineZoom(zoom){
 const scroll=$('#timeline-scroll');
 const oldX=75+state.playhead*pxPerSec();
 const visible=scroll&&oldX>=scroll.scrollLeft&&oldX<=scroll.scrollLeft+scroll.clientWidth;
 const offset=visible?oldX-scroll.scrollLeft:(scroll?scroll.clientWidth/2:0);
 state.zoom=zoom;
 revealPlayhead=true;
 try{renderTimeline()}finally{revealPlayhead=false}
 if(scroll){
  scroll.scrollLeft=Math.max(0,75+state.playhead*pxPerSec()-offset);
  renderTimeline();
 }
}
let revealPlayhead=false;
function seek(t){
 state.playhead=Math.max(0,Math.min(duration(),Number(t)||0));
 revealPlayhead=true;
 try{renderTimeline()}finally{revealPlayhead=false}
 // A jump of the playhead while playing (click on the ruler, going back) must also move the video, not only the audio.
 forceMediaResync=state.playing;
 try{previewAtPlayhead()}finally{forceMediaResync=false}
}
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
  if(!['video','image','audio','color','text'].includes(clip.type))continue;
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

// Floating point error must not open a one-sample gap between two touching clips.
const BOUNDARY_EPS=0.0005;

function activeClip(){return state.clips.filter(c=>state.playhead>=c.start-BOUNDARY_EPS&&state.playhead<c.start+c.duration&&(c.type==='video'||c.type==='image'||c.type==='color')).sort((a,b)=>a.trackId-b.trackId||a.start-b.start)[0]}

const multiPreviewElements = new Map();

function activeVisualClips(){
 return state.clips
  .filter(c=>
   ['video','image','color'].includes(c.type) &&
   state.playhead>=Number(c.start||0)-BOUNDARY_EPS &&
   state.playhead<Number(c.start||0)+Number(c.duration||0)
  )
  .sort((a,b)=>
   Number(a.trackId)-Number(b.trackId) ||
   Number(a.start)-Number(b.start)
  );
}

function pauseMultiPreviewVideos(){
 for(const entry of multiPreviewElements.values()){
  if(entry.element instanceof HTMLVideoElement){
   entry.element.pause();
  }
 }
}

function removeLayerEntry(id){
 const entry=multiPreviewElements.get(id);
 if(!entry)return;
 entry.element.pause?.();
 entry.element.removeAttribute('src');
 entry.element.load?.();
 entry.element.remove();
 multiPreviewElements.delete(id);
}

function clearMultiPreview(){
 const frame=$('#preview-frame');
 if(frame)frame.classList.remove('multi-preview-active');

 pauseMultiPreviewVideos();

 // layers that are about to be needed (see warmUpcomingLayers) stay loaded, hidden
 for(const id of [...multiPreviewElements.keys()]){
  if(warmWanted.has(id)){
   const entry=multiPreviewElements.get(id);
   const element=entry.element;
   element.style.visibility='hidden';
   element.style.zIndex='0';
   if(element instanceof HTMLVideoElement){entry.shown=false;entry.activatedAt=0}
  }else removeLayerEntry(id);
 }
}

// Layers of clips that will overlap soon (picture in picture) are loaded and positioned ahead of time,
// otherwise a layer starts cold when the overlap begins and stays black until the file is opened and decoded.
const warmWanted=new Set();
let lastWarmCheck=0;
function layerContainer(){
 const frame=$('#preview-frame');
 if(!frame)return null;
 let container=$('#preview-layers');
 if(!container){
  container=document.createElement('div');
  container.id='preview-layers';
  const vignette=$('#vignette-overlay');
  frame.insertBefore(container,vignette||null);
 }
 return container;
}

function ensureLayerEntry(c){
 let entry=multiPreviewElements.get(c.id);
 const media=c.type==='color'?null:state.media.find(m=>m.path===c.mediaPath);
 if(c.type!=='color'&&(!media||!media.url))return null;
 if(!entry){
  let element;
  if(c.type==='video'){
   element=document.createElement('video');
   element.playsInline=true;
   element.preload='auto';
   element.controls=false;
   element.muted=true;
   element.setAttribute('playsinline','');
   const again=()=>requestAnimationFrame(()=>{if(multiPreviewElements.get(c.id)?.element===element&&$('#preview-frame')?.classList.contains('multi-preview-active'))previewAtPlayhead()});
   element.addEventListener('loadeddata',again);
   element.addEventListener('seeked',again);
  }else if(c.type==='image'){
   element=document.createElement('img');
   element.alt=c.name||'Preview image';
  }else{
   element=document.createElement('div');
  }
  element.className='multi-preview-layer';
  element.dataset.clipId=c.id;
  element.style.visibility='hidden';
  entry={element,source:null,created:performance.now(),shown:c.type!=='video'};
  multiPreviewElements.set(c.id,entry);
  layerContainer()?.appendChild(element);
 }
 const element=entry.element;
 if(c.type!=='color'){
  const srcUrl=c.type==='video'?vidSrc(media):media.url;
  if(entry.source!==srcUrl){
   if(element instanceof HTMLVideoElement){
    element.pause();
    element.src=srcUrl;
    element.load();
   }else{
    element.src=srcUrl;
   }
   entry.source=srcUrl;
  }
 }
 return entry;
}

function warmUpcomingLayers(){
 const now=performance.now();
 if(now-lastWarmCheck<300)return;
 lastWarmCheck=now;
 const ph=state.playhead;
 const visual=state.clips.filter(c=>['video','image','color'].includes(c.type));
 const wanted=new Set();
 for(const c of visual){
  if(c.type!=='video')continue;
  const start=Number(c.start)||0, end=start+(Number(c.duration)||0);
  if(end<=ph||start>ph+5)continue;
  const overlaps=visual.some(d=>{
   if(d===c)return false;
   const ds=Number(d.start)||0, de=ds+(Number(d.duration)||0);
   return ds<end-1e-6&&de>start+1e-6&&de>ph&&ds<=ph+5;
  });
  if(overlaps)wanted.add(c.id);
 }
 warmWanted.clear();
 wanted.forEach(id=>warmWanted.add(id));
 const activeNow=new Set(activeVisualClips().map(c=>c.id));
 for(const id of wanted){
  const c=state.clips.find(x=>x.id===id);
  const entry=ensureLayerEntry(c);
  if(!entry)continue;
  const element=entry.element;
  if(!activeNow.has(id)||!$('#preview-frame')?.classList.contains('multi-preview-active')){
   if(element instanceof HTMLVideoElement&&element.readyState>=1&&!element.seeking){
    const t=clipSrcTime(c,Math.max(ph,Number(c.start)||0));
    if(Math.abs((element.currentTime||0)-t)>0.1){try{element.currentTime=t}catch{}}
   }
  }
 }
 for(const id of [...multiPreviewElements.keys()]){
  if(!wanted.has(id)&&!activeNow.has(id))removeLayerEntry(id);
 }
}

// A layer stays hidden until it shows the right frame. Black rectangle is worse than showing nothing,
// the other layers (and the frame that was on the screen before) stay visible meanwhile.
function layerHasFrame(entry,element,target){
 if(entry.shown)return true;
 if(!(element instanceof HTMLVideoElement))return true;
 if(!entry.activatedAt)entry.activatedAt=performance.now();
 const ok=element.readyState>=2&&!element.seeking&&Math.abs((element.currentTime||0)-target)<0.35;
 // after 10 s the layer is shown anyway, so that a file that cannot be decoded never makes the layer vanish for good
 if(ok||performance.now()-entry.activatedAt>10000){entry.shown=true;return true}
 return false;
}

function renderMultiTrackPreview(clips){
 const frame=$('#preview-frame');
 const placeholder=$('.preview-placeholder');
 if(!frame)return;

 const container=layerContainer();
 const wasMulti=frame.classList.contains('multi-preview-active');
 if(!wasMulti)holdFrameForLayers();
 frame.classList.add('multi-preview-active');

 const activeIds=new Set(clips.map(c=>c.id));

 for(const [id,entry] of [...multiPreviewElements]){
  if(activeIds.has(id))continue;
  if(warmWanted.has(id)){
   entry.element.style.visibility='hidden';
   entry.element.style.zIndex='0';
   if(entry.element instanceof HTMLVideoElement){entry.shown=false;entry.activatedAt=0}
   if(entry.element instanceof HTMLVideoElement&&!entry.element.paused)entry.element.pause();
  }else removeLayerEntry(id);
 }

 const topVideo=[...clips].reverse().find(c=>c.type==='video');
 let allShown=true;

 clips.forEach((c,index)=>{
  const entry=ensureLayerEntry(c);
  if(!entry)return;
  const element=entry.element;

  if(c.type==='color')element.style.backgroundColor=c.color||'black';

  element.style.zIndex=String(index+1);
  element.style.opacity=String(clipFadeOpacity(c));
  applyPreviewFilter(element,c);
  element.style.transformOrigin='center center';
  applyClipTransform(element,c);

  if(element instanceof HTMLVideoElement){
   const target=clipSrcTime(c);
   applyRate(element,c);

   element.muted=c.id!==topVideo?.id;
   setTimelinePreviewVolume(element,c.id===topVideo?.id
    ?Math.max(0,Math.min(1,keyframeValue(c,'volume',c.volume??1)))
    :0);

   if(element.readyState>=1){
    if(videoNeedsSeek(element,target,c.reverse)||(state.playing&&!c.reverse&&Math.abs((element.currentTime||0)-target)>.5)){
     try{element.currentTime=target}catch{}
    }
   }else if(!element.dataset.seekPending){
    element.dataset.seekPending='1';
    element.addEventListener('loadedmetadata',()=>{
     delete element.dataset.seekPending;
     if(multiPreviewElements.get(c.id)?.element!==element)return;
     const t=clipSrcTime(c);
     try{element.currentTime=t}catch{}
    },{once:true});
   }

   if(state.playing&&element.paused&&!c.reverse){
    element.play().catch(()=>{});
   }else if(!state.playing&&!element.paused){
    element.pause();
   }

   const visible=layerHasFrame(entry,element,target);
   element.style.visibility=visible?'visible':'hidden';
   if(!visible)allShown=false;
  }else{
   element.style.visibility='visible';
  }

  container.appendChild(element);
 });

 if(allShown)hideHeldFrame();

 if(placeholder){
  placeholder.style.setProperty(
   'display',clips.length?'none':'flex','important'
  );
 }

 const stage=$('#preview-stage');
 if(stage)stage.style.setProperty('background','#090a0c','important');

 // Vignette se u višeslojnom režimu zasad ne primenjuje
 // globalno, jer bi to menjalo izgled pojedinačnih slojeva.
 setVignettePreview(0);
}

// When the preview switches from one clip to several layers, the frame that is on the screen stays
// (as a still picture under the layers) until every layer has its own frame.
function holdFrameForLayers(){
 const cv=document.getElementById('video-hold');
 const v=document.getElementById('video-preview');
 if(!cv||!v||!v.classList.contains('active')||v.readyState<2||!v.videoWidth)return;
 try{
  cv.width=v.videoWidth;
  cv.height=v.videoHeight;
  cv.getContext('2d').drawImage(v,0,0);
 }catch{return}
 cv.style.display='block';
 const token=++holdToken;
 setTimeout(()=>{if(token===holdToken)cv.style.display='none'},10500);
}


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
  const target = clipSrcTime(clip);
  applyRate(audio, clip);
  if(clip.reverse){audio.pause();continue}

  const clipDuration = Math.max(0.001, Number(clip.duration) || 0.001);
  const fadeIn = Math.min(clipDuration, Math.max(0, Number(clip.audioFadeIn) || 0));
  const fadeOut = Math.min(clipDuration, Math.max(0, Number(clip.audioFadeOut) || 0));

  let fadeVolume = 1;

  if(fadeIn > 0) fadeVolume = Math.min(fadeVolume, elapsed / fadeIn);
  if(fadeOut > 0) fadeVolume = Math.min(fadeVolume, (clipDuration - elapsed) / fadeOut);

  const clipVolume = Math.max(0, Math.min(1, keyframeValue(clip,'volume',clip.volume ?? 1)));
  setTimelinePreviewVolume(audio,
   Math.max(0,Math.min(1,clipVolume * fadeVolume))
  );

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

function keyframeValue(c, property, fallback){
 const base=Number(fallback);
 const defaultValue=Number.isFinite(base)?base:0;
 const frames=(Array.isArray(c.keyframes)?c.keyframes:[])
  .filter(k=>k.property===property&&Number.isFinite(Number(k.time))&&Number.isFinite(Number(k.value)))
  .sort((a,b)=>Number(a.time)-Number(b.time));

 if(!frames.length)return defaultValue;

 const t=Math.max(0,state.playhead-Number(c.start||0));
 if(t<=Number(frames[0].time))return Number(frames[0].value);
 if(t>=Number(frames[frames.length-1].time))return Number(frames[frames.length-1].value);

 for(let i=0;i<frames.length-1;i++){
  const a=frames[i],b=frames[i+1];
  const ta=Number(a.time),tb=Number(b.time);
  if(t>=ta&&t<=tb){
   const progress=(t-ta)/Math.max(.000001,tb-ta);
   return Number(a.value)+(Number(b.value)-Number(a.value))*progress;
  }
 }
 return defaultValue;
}

// Statička transformacija klipa (vidi src/engine/clip-transform.js): crop, flip, skala, rotacija, pozicija.
// Pozicija je u % okvira projekta (50 = centar), isto kao u exportu.
function clipStatic(c,key,def){const v=Number(c&&c[key]);return Number.isFinite(v)?v:def}
function clipCrop(c){
 const g=k=>Math.max(0,Math.min(95,clipStatic(c,k,0)));
 let l=g('cropLeft'),r=g('cropRight'),t=g('cropTop'),b=g('cropBottom');
 if(l+r>95){const k=95/(l+r);l*=k;r*=k}
 if(t+b>95){const k=95/(t+b);t*=k;b*=k}
 return {l,r,t,b};
}
function clipTransform(c){
 const frame=$('#preview-frame');
 const fw=frame?frame.clientWidth:0,fh=frame?frame.clientHeight:0;
 const px=keyframeValue(c,'positionX',clipStatic(c,'positionX',50))-50;
 const py=keyframeValue(c,'positionY',clipStatic(c,'positionY',50))-50;
 const sx=Math.max(.01,keyframeValue(c,'scaleX',clipStatic(c,'scaleX',1)));
 const sy=Math.max(.01,keyframeValue(c,'scaleY',clipStatic(c,'scaleY',1)));
 const rot=clipStatic(c,'rotation',0);
 const fx=c.flipH?-1:1,fy=c.flipV?-1:1;
 const move=fw&&fh?'translate('+(px/100*fw)+'px, '+(py/100*fh)+'px)':'translate('+px+'%, '+py+'%)';
 return move+(rot?' rotate('+rot+'deg)':'')+' scale('+(sx*fx)+', '+(sy*fy)+')';
}

function applyClipTransform(element,c){
 if(!element)return;
 element.style.transformOrigin='center center';
 element.style.transform=clipTransform(c);
 const k=clipCrop(c);
 element.style.clipPath=(k.l||k.r||k.t||k.b)?'inset('+k.t+'% '+k.r+'% '+k.b+'% '+k.l+'%)':'';
}

function previewFilter(c){
 const brightness=keyframeValue(c,'brightness',c.brightness||0);
 const contrast=keyframeValue(c,'contrast',c.contrast??1);
 const saturation=keyframeValue(c,'saturation',c.saturation??1);
 return 'brightness('+(1+brightness)+') contrast('+contrast+') saturate('+saturation+') '+(Number(c.grayscale)?'grayscale(1)':'')+' '+(Number(c.sepia)?'sepia(1)':'');
}

function applyPreviewFilter(element,c){
 if(!element)return;

 const sharpen=Math.max(0,Math.min(5,Number(c.sharpen)||0));
 const baseFilter=previewFilter(c);

 if(sharpen<=0){
  element.style.filter=baseFilter;
  return;
 }

 const frame=$('#preview-frame');
 if(!frame){
  element.style.filter=baseFilter;
  return;
 }

 const ns='http://www.w3.org/2000/svg';
 let defs=$('#veggix-sharpen-defs');

 if(!defs){
  defs=document.createElementNS(ns,'svg');
  defs.id='veggix-sharpen-defs';
  defs.setAttribute('width','1');
  defs.setAttribute('height','1');
  defs.style.position='absolute';
  defs.style.left='0';
  defs.style.top='0';
  defs.style.opacity='0';
  defs.style.pointerEvents='none';
  defs.style.overflow='visible';
  frame.appendChild(defs);
 }

 const clipId=String(c.id||'clip').replace(/[^a-zA-Z0-9_-]/g,'');
 const filterId='veggix-effects-'+clipId;
 let svgFilter=document.getElementById(filterId);

 if(!svgFilter){
  svgFilter=document.createElementNS(ns,'filter');
  svgFilter.id=filterId;
  defs.appendChild(svgFilter);
 }

 svgFilter.setAttribute('filterUnits','objectBoundingBox');
 svgFilter.setAttribute('primitiveUnits','userSpaceOnUse');
 svgFilter.setAttribute('x','-10%');
 svgFilter.setAttribute('y','-10%');
 svgFilter.setAttribute('width','120%');
 svgFilter.setAttribute('height','120%');

 let matrix=Array.from(svgFilter.children)
  .find(node=>node.localName==='feConvolveMatrix');

 if(!matrix){
  svgFilter.replaceChildren();
  matrix=document.createElementNS(ns,'feConvolveMatrix');
  matrix.setAttribute('order','3');
  matrix.setAttribute('divisor','1');
  matrix.setAttribute('bias','0');
  matrix.setAttribute('edgeMode','duplicate');
  matrix.setAttribute('preserveAlpha','true');
  svgFilter.appendChild(matrix);
 }

 const amount=sharpen/5;
 const side=-amount;
 const center=1+(4*amount);

 matrix.setAttribute(
  'kernelMatrix',
  '0 '+side+' 0 '+side+' '+center+' '+side+' 0 '+side+' 0'
 );

 element.style.filter=baseFilter+' url(#'+filterId+')';
}
function clipFadeOpacity(c){
 const elapsed=Math.max(0,state.playhead-Number(c.start||0));
 const duration=Math.max(.001,Number(c.duration)||.001);
 const fadeIn=Math.min(duration,Math.max(0,Number(c.fadeIn)||0));
 const fadeOut=Math.min(duration,Math.max(0,Number(c.fadeOut)||0));
 let opacity=1;

 if(fadeIn>0)opacity=Math.min(opacity,elapsed/fadeIn);
 if(fadeOut>0)opacity=Math.min(opacity,(duration-elapsed)/fadeOut);

 opacity*=keyframeValue(c,'opacity',1);
 return Math.max(0,Math.min(1,opacity));
}

function fitPreviewFrame(){
 const stage=$('#preview-stage');
 const frame=$('#preview-frame');
 if(!stage||!frame)return null;

 const resolution=$('#resolution')?.value||'1920 × 1080';
 const dimensions=resolution.match(/(\d+)\s*[×x]\s*(\d+)/i);
 const outputWidth=dimensions?Number(dimensions[1]):1920;
 const outputHeight=dimensions?Number(dimensions[2]):1080;

 const stageWidth=stage.clientWidth;
 const stageHeight=stage.clientHeight;

 if(!stageWidth||!stageHeight||!outputWidth||!outputHeight)return frame;

 const scale=Math.min(
  stageWidth/outputWidth,
  stageHeight/outputHeight
 );

 frame.style.width=(outputWidth*scale)+'px';
 frame.style.height=(outputHeight*scale)+'px';

 return frame;
}

function setVignettePreview(value){
 const layer=$('#vignette-overlay');
 const stage=fitPreviewFrame();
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
  setTimelinePreviewVolume(v,
   Math.max(0,Math.min(1,keyframeValue(c,'volume',c.volume??1)))
  );
  v.classList.add('active');
  v.style.opacity=String(layerOpacity);
  v.style.webkitMaskImage=mask;
  v.style.maskImage=mask;
  v.style.webkitMaskSize='100% 100%';
  v.style.maskSize='100% 100%';
  v.style.webkitMaskRepeat='no-repeat';
  v.style.maskRepeat='no-repeat';
  applyPreviewFilter(v,c);
  applyClipTransform(v,c);

  if(secondaryPreviewSource!==c.id||v.src!==vidSrc(m)){
   v.pause();
   v.src=vidSrc(m);
   secondaryPreviewSource=c.id;
   v.addEventListener('loadedmetadata',()=>{
    if(secondaryPreviewSource===c.id){
     const t=clipSrcTime(c);
     try{v.currentTime=t}catch{}
    }
   },{once:true});
  }

  const target=clipSrcTime(c);
  applyRate(v,c);
  if(videoNeedsSeek(v,target,c.reverse)){
   try{v.currentTime=target}catch{}
  }
  if(state.playing&&v.paused&&!c.reverse){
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
  applyPreviewFilter(im,c);
  applyClipTransform(im,c);
  secondaryPreviewSource=c.id;
 }
}


function renderTitleOverlay(){
 const stage=fitPreviewFrame()||$('#preview-stage');
 if(!stage)return;

 let overlay=$('#veggix-title-overlay');
 if(!overlay){
  overlay=document.createElement('div');
  overlay.id='veggix-title-overlay';
  overlay.className='veggix-title-overlay';
  stage.appendChild(overlay);
 }

 const resolution=$('#resolution')?.value||'1920 × 1080';
 const dimensions=resolution.match(/(\d+)\s*[×x]\s*(\d+)/i);
 const outputWidth=dimensions?Number(dimensions[1]):1920;
 const outputHeight=dimensions?Number(dimensions[2]):1080;

 const stageWidth=stage.clientWidth;
 const stageHeight=stage.clientHeight;

 if(!stageWidth||!stageHeight){
  overlay.replaceChildren();
  return;
 }

 const scale=Math.min(
  stageWidth/outputWidth,
  stageHeight/outputHeight
 );

 const viewportWidth=outputWidth*scale;
 const viewportHeight=outputHeight*scale;

 overlay.style.width=viewportWidth+'px';
 overlay.style.height=viewportHeight+'px';

 const activeTitles=state.clips.filter(c=>
  c.type==='text' &&
  state.playhead>=Number(c.start||0) &&
  state.playhead<Number(c.start||0)+Number(c.duration||0)
 );

 const fragment=document.createDocumentFragment();

 for(const c of activeTitles){
  const title=document.createElement('div');
  title.className='veggix-title-item';
  title.textContent=String(c.text??'');

  const align=c.textAlign||'center';
  const x=Math.max(0,Math.min(100,keyframeValue(c,'positionX',Number(c.textX??50))));
  const y=Math.max(0,Math.min(100,keyframeValue(c,'positionY',Number(c.textY??50))));

  title.style.left=x+'%';
  title.style.top=y+'%';
  title.style.textAlign=align;
  title.style.transform=
   align==='left'?'translate(0,-50%)':
   align==='right'?'translate(-100%,-50%)':
   'translate(-50%,-50%)';

  title.style.fontFamily=c.fontFamily||'DejaVu Sans';
  title.style.fontSize=
   Math.max(1,Number(c.fontSize||64)*scale)+'px';
  title.style.fontWeight=c.bold?'700':'400';
  title.style.color=c.fontColor||'#ffffff';
  title.style.opacity=String(clipFadeOpacity(c));

  title.style.webkitTextStroke=
   Math.max(0,Number(c.outlineWidth)||0)*scale+'px '+
   (c.outlineColor||'#000000');

  title.style.textShadow=c.shadow
   ?'2px 2px 5px rgba(0,0,0,.9)'
   :'none';

  if(c.background){
   title.style.background=c.backgroundColor||'#000000';
   title.style.padding='0.18em 0.3em';
  }

  fragment.appendChild(title);
 }

 overlay.replaceChildren(fragment);
}

// ---- No black frame when the preview switches to the next clip ----
// The <video> element is empty while a new source loads. The last frame is copied to a canvas
// that stays visible until the new source shows a frame at the right position.
let holdToken=0;
function hideHeldFrame(){
 holdToken++;
 const cv=document.getElementById('video-hold');
 if(cv)cv.style.display='none';
}
function holdVideoFrame(v,target){
 const cv=document.getElementById('video-hold');
 if(!cv||!v.classList.contains('active')||v.readyState<2||!v.videoWidth)return;
 try{
  cv.width=v.videoWidth;
  cv.height=v.videoHeight;
  cv.getContext('2d').drawImage(v,0,0);
 }catch{return}
 cv.style.display='block';
 const token=++holdToken;
 const done=()=>{if(token===holdToken)cv.style.display='none'};
 const timer=setTimeout(done,700);
 const finish=()=>{clearTimeout(timer);requestAnimationFrame(done)};
 const wait=()=>{
  if(token!==holdToken)return;
  if(typeof v.requestVideoFrameCallback==='function'){
   v.requestVideoFrameCallback((now,meta)=>{
    if(token!==holdToken)return;
    if(Math.abs((meta.mediaTime||0)-target)<0.25)finish();
    else wait();
   });
  }else{
   v.addEventListener('seeked',finish,{once:true});
  }
 };
 wait();
}

function previewAtPlayhead(){
 if(renderPreviewActive){
  if(!invalidateRenderPreviewIfChanged()){
   if(!state.playing){const rv=$('#render-preview-video');if(rv&&!rv.paused)rv.pause()}
   syncRenderPreviewPosition();
   return;
  }
 }
 renderTitleOverlay();
 syncTimelineAudio();
 warmUpcomingLayers();
 const visualClips=activeVisualClips();
 const hasActiveTransition=visualClips.some(c=>c.transition==='crossfade'||c.transition==='dissolve');
 if(visualClips.length>1&&!hasActiveTransition){
  renderMultiTrackPreview(visualClips);
  return;
 }
 clearMultiPreview();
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
  setTimelinePreviewVolume(primary,0);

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
  setTimelinePreviewVolume(secondary,
   Math.max(0,Math.min(1,keyframeValue(c,'volume',c.volume??1)))
  );

  previewSource=c.id;
  secondaryPreviewSource=previousSource;
 }

 const v=$('#video-preview'),im=$('#image-preview'),ph=$('.preview-placeholder');
 const stage=$('#preview-stage');

 if(!c){
  hideHeldFrame();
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
   if(previewSource!==underlay.id||v.src!==vidSrc(underlayMedia)){
    v.pause();
    holdVideoFrame(v,clipSrcTime(underlay));
    v.src=vidSrc(underlayMedia);
    previewSource=underlay.id;

    v.addEventListener('loadedmetadata',()=>{
     if(previewSource===underlay.id){
      const t=clipSrcTime(underlay);
      try{v.currentTime=t}catch{}
     }
    },{once:true});
   }

   const target=clipSrcTime(underlay);
   applyRate(v,underlay);

   if(videoNeedsSeek(v,target,underlay.reverse)){
    try{v.currentTime=target}catch{}
   }

   v.removeAttribute('muted');
   v.muted=false;
   setTimelinePreviewVolume(v,
    Math.max(0,Math.min(1,keyframeValue(underlay,'volume',underlay.volume??1)))
   );

   if(state.playing&&v.paused&&!underlay.reverse)v.play().catch(()=>{});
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
  if(previewSource!==c.id||v.src!==vidSrc(m)){
   v.pause();
   holdVideoFrame(v,clipSrcTime(c));
   v.src=vidSrc(m);
   previewSource=c.id;
   v.addEventListener('loadedmetadata',()=>{
    if(previewSource===c.id){
     const t=clipSrcTime(c);
     try{v.currentTime=t}catch{}
    }
   },{once:true});
  }
  const target=clipSrcTime(c);
  applyRate(v,c);
  if(videoNeedsSeek(v,target,c.reverse)){
   try{v.currentTime=target}catch{}
  }
  applyPreviewFilter(v,c);
  applyClipTransform(v,c);
  if(state.playing&&v.paused&&!c.reverse)v.play().catch(()=>{});
  if(!state.playing&&!v.paused)v.pause();
 }else{
  v.pause();
  v.classList.remove('active');
  if(previewSource!==c.id||im.src!==m.url)im.src=m.url;
  im.classList.add('active');
  previewSource=c.id;
  im.style.opacity=String(clipFadeOpacity(c));
  applyPreviewFilter(im,c);
  applyClipTransform(im,c);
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
    setTimelinePreviewVolume(outgoingVideo,
     Math.max(0,Math.min(1,keyframeValue(c,'volume',c.volume??1)*(1-progress)))
    );
   }else{
    setTimelinePreviewVolume(outgoingVideo,0);
   }

   if(incoming.type==='video'){
    incomingVideo.removeAttribute('muted');
    incomingVideo.muted=false;
    setTimelinePreviewVolume(incomingVideo,
     Math.max(0,Math.min(1,keyframeValue(incoming,'volume',incoming.volume??1)*progress))
    );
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
  setTimelinePreviewVolume(v,
   Math.max(0,Math.min(1,keyframeValue(c,'volume',c.volume??1)))
  );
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
function split(){
 // Only the selected clip(s) are split, never the other clips that happen to be under the playhead.
 const selected=selClips();
 if(!selected.length){msg('Select a clip to split');return}
 const targets=selected.filter(c=>state.playhead>c.start+.02&&state.playhead<c.start+c.duration-.02);
 if(!targets.length){
  msg('Place playhead inside the selected clip to split');return;
 }
 snapshot();
 const rights=[];
 for(const c of targets){
  const offset=state.playhead-c.start;
  const originalFrames=Array.isArray(c.keyframes)?c.keyframes:[];
  const right={
   ...c,
   id:crypto.randomUUID(),
   start:state.playhead,
   sourceIn:c.reverse?c.sourceIn:c.sourceIn+offset*clipSpeed(c),
   duration:c.start+c.duration-state.playhead,
   keyframes:originalFrames
    .filter(k=>Number(k.time)>=offset-.001)
    .map(k=>({...k,time:Math.max(0,Number(k.time)-offset)}))
  };
  c.keyframes=originalFrames
   .filter(k=>Number(k.time)<=offset+.001)
   .map(k=>({...k}));
  if(c.reverse)c.sourceIn=c.sourceIn+(c.duration-offset)*clipSpeed(c);
  c.duration=offset;
  state.clips.push(right);
  rights.push(right.id);
 }
 setSelection(rights);
 render();
 msg(rights.length>1?rights.length+' clips split':'Clip split');
}
function deleteSelected(){
 const ids=new Set(selIds());
 if(!ids.size)return;
 snapshot();
 state.clips=state.clips.filter(c=>!ids.has(c.id));
 setSelection([]);
 render();
 msg(ids.size>1?ids.size+' clips deleted':'Clip deleted');
}
function undo(){if(!state.history.length)return;state.future.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));restore(state.history.pop());msg('Undo')}
function redo(){if(!state.future.length)return;state.history.push(JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers}));restore(state.future.pop());msg('Redo')}
async function save(){let data={format:'veggix-vegas',version:7,projectName:state.projectName,fps:Number($('#fps').value),resolution:$('#resolution').value,media:state.media,clips:state.clips,tracks:state.tracks,markers:state.markers};let p=await window.veggix.saveProject(data);if(p){state.projectName=p.split('/').pop();render();markProjectSaved();msg('Project saved');return true}return false}
async function openProject(){let d=await window.veggix.openProject();if(!d)return;if(d.format!=='veggix-vegas'){msg('Unsupported project file');return}state.media=d.media||[];state.clips=(d.clips||[]).map(c=>({volume:1,brightness:0,contrast:1,saturation:1,sharpen:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none',...c}));state.tracks=d.tracks||state.tracks;state.markers=d.markers||[];state.projectName=d.projectName||'Project';state.fps=d.fps||25;$('#fps').value=state.fps;if(d.resolution)setResolutionOption(d.resolution);state.selected=null;state.playhead=0;state.history=[];state.future=[];state.range=null;render();markProjectSaved();rangeChanged();msg('Project loaded');prepareAllMedia()}
function setResolutionOption(value){
 const select=$('#resolution');
 if(!select)return;
 let option=[...select.options].find(o=>o.value===value||o.textContent===value);
 if(!option){
  option=document.createElement('option');
  option.value=value;
  option.textContent=value;
  select.appendChild(option);
 }
 select.value=value;
}

let projectSettingsMode='new';

function openProjectSettings(mode='new'){
 projectSettingsMode=mode;
 const current=$('#resolution').value||'1920 × 1080';
 const dimensions=current.match(/^(\d+)\s*[×x]\s*(\d+)$/i);
 const currentValue=dimensions?dimensions[1]+'x'+dimensions[2]:'1920x1080';
 const preset=$('#project-preset');
 const known=[...preset.options].some(o=>o.value===currentValue);
 preset.value=known?currentValue:'custom';
 $('#project-width').value=dimensions?dimensions[1]:1080;
 $('#project-height').value=dimensions?dimensions[2]:1920;
 $('#project-fps').value=String(state.fps||25);
 $('#project-custom-dimensions').classList.toggle('hidden',preset.value!=='custom');
 updateProjectSettingsSummary();
 $('#project-settings-modal').classList.remove('hidden');
}

function updateProjectSettingsSummary(){
 const preset=$('#project-preset').value;
 let width,height;
 if(preset==='custom'){
  width=Number($('#project-width').value);
  height=Number($('#project-height').value);
 }else{
  [width,height]=preset.split('x').map(Number);
 }
 const fps=Number($('#project-fps').value);
 $('#project-settings-summary').textContent=
  width>0&&height>0?width+' × '+height+' · '+fps+' FPS':'Enter project dimensions';
}

function closeProjectSettings(){
 $('#project-settings-modal').classList.add('hidden');
}

function applyProjectSettings(){
 const preset=$('#project-preset').value;
 let width,height;
 if(preset==='custom'){
  width=Number($('#project-width').value);
  height=Number($('#project-height').value);
 }else{
  [width,height]=preset.split('x').map(Number);
 }

 const fps=Number($('#project-fps').value);
 if(!Number.isInteger(width)||!Number.isInteger(height)||
    width<16||height<16||width>8192||height>8192||
    width%2!==0||height%2!==0){
  msg('Width and height must be even integers between 16 and 8192.');
  return;
 }
 if(![24,25,30,50,60].includes(fps)){
  msg('Invalid project frame rate.');
  return;
 }

 const resolution=width+' × '+height;
 setResolutionOption(resolution);
 $('#fps').value=String(fps);
 state.fps=fps;

 if(projectSettingsMode==='new'||projectSettingsMode==='startup'){
  state.media=[];
  state.clips=[];
  state.markers=[];
  state.selected=null;
  state.playhead=0;
  state.projectName='Untitled project';
  state.history=[];
  state.future=[];
  state.range=null;
 }

 closeProjectSettings();
 render();
 if(projectSettingsMode==='new'||projectSettingsMode==='startup'){markProjectSaved();rangeChanged()}
 fitPreviewFrame();
 renderTitleOverlay();
 renderTimeline();
 msg('Project settings applied · '+resolution+' · '+fps+' FPS');
}

$('#project-preset').addEventListener('change',()=>{
 $('#project-custom-dimensions').classList.toggle('hidden',$('#project-preset').value!=='custom');
 updateProjectSettingsSummary();
});
$('#project-width').addEventListener('input',updateProjectSettingsSummary);
$('#project-height').addEventListener('input',updateProjectSettingsSummary);
$('#project-fps').addEventListener('change',updateProjectSettingsSummary);
$('#project-settings-cancel').onclick=closeProjectSettings;
$('#project-settings-create').onclick=applyProjectSettings;

function newProject(){
 if(!confirm('Create a new project? Unsaved changes will be lost.'))return;
 openProjectSettings('new');
}
function togglePlay(){
 if(renderPreviewActive){
  const video=$('#render-preview-video');

  if(state.playing){
   state.playing=false;
   lastPlaybackTick=0;
   state.playhead=video.currentTime||state.playhead;
   video.pause();
   $('#play-btn').textContent='▶';
   $('#play-state').textContent='PAUSED';
   renderTimeline();
   return;
  }

  if(state.playhead>=renderPreviewEnd()-0.01||state.playhead<renderPreviewOffset())state.playhead=renderPreviewOffset();
  syncRenderPreviewPosition();
  state.playing=true;
  $('#play-btn').textContent='Ⅱ';
  $('#play-state').textContent='PLAYING';
  video.play().catch(error=>{
   state.playing=false;
   $('#play-btn').textContent='▶';
   $('#play-state').textContent='PAUSED';
   console.warn('Render Preview playback:',error);
  });
  return;
 }

 if(state.playing){
  state.playing=false;
  lastPlaybackTick=0;
  $('#video-preview').pause();
  pauseMultiPreviewVideos();
  syncTimelineAudio();
  $('#play-btn').textContent='▶';
  $('#play-state').textContent='PAUSED';
  return;
 }

 if(!state.clips.length){
  msg('Add a clip to the timeline first');
  return;
 }

 if(state.playhead>=duration())state.playhead=0;
 state.playing=true;
 $('#play-btn').textContent='Ⅱ';
 $('#play-state').textContent='PLAYING';
 previewAtPlayhead();
 logPreviewAudio('PLAY START');
}

function stop(){
 state.playing=false;
 lastPlaybackTick=0;
 const renderVideo=$('#render-preview-video');
 if(renderVideo)renderVideo.pause();
 $('#video-preview').pause();
 $('#video-preview-b').pause();
 pauseMultiPreviewVideos();
 pauseTimelineAudio();
 $('#play-btn').textContent='▶';
 $('#play-state').textContent='READY';
 seek(renderPreviewActive?renderPreviewOffset():0);
}

let lastPlaybackTick=0;

setInterval(()=>{
 if(!state.playing)return;

 if(renderPreviewActive){
  const video=$('#render-preview-video');
  if(video&&Number.isFinite(video.currentTime)){
   state.playhead=Math.min(duration(),renderPreviewOffset()+video.currentTime);
  }

  if(video&&(video.ended||
     (Number.isFinite(video.duration)&&video.duration>0&&
      video.currentTime>=video.duration-.04))){
   // End of the rendered preview: stop on the last frame and keep the preview, so Play starts it again
   // and Stop / the Render Preview button work as expected.
   state.playhead=Math.min(duration(),renderPreviewEnd());
   state.playing=false;
   video.pause();
   lastPlaybackTick=0;

   $('#play-btn').textContent='▶';
   $('#play-state').textContent='END';
  }

  renderTimeline();
  return;
 }

 const now=performance.now();
 if(!lastPlaybackTick)lastPlaybackTick=now;
 const delta=Math.min(.1,(now-lastPlaybackTick)/1000);
 lastPlaybackTick=now;
 state.playhead+=delta;

 if(state.playhead>=duration()){
  state.playhead=duration();
  state.playing=false;
  $('#video-preview').pause();
  pauseMultiPreviewVideos();
  $('#play-btn').textContent='▶';
  $('#play-state').textContent='END';
  lastPlaybackTick=0;
  renderTimeline();
  previewAtPlayhead();
  return;
 }

 previewAtPlayhead();
 renderTimeline();
},40);

function insertTrackByType(track){
 const order={video:0,text:1,audio:2};
 const rank=order[track.type]??3;
 let index=state.tracks.findIndex(t=>(order[t.type]??3)>rank);
 if(index<0)index=state.tracks.length;
 state.tracks.splice(index,0,track);
}

function addTextClip(){
 let track=state.tracks.find(t=>t.type==='text');
 snapshot();
 if(!track){
  const same=state.tracks.filter(t=>t.type==='text').length;
  const id=Math.max(-1,...state.tracks.map(t=>t.id))+1;
  track={id,name:`TEXT ${same+1}`,type:'text'};
  insertTrackByType(track);
 }
 const clip={
  id:crypto.randomUUID(),
  name:'Title',
  type:'text',
  trackId:track.id,
  start:snapTime(Math.max(0,state.playhead),0.12),
  duration:5,
  sourceIn:0,
  text:'Your title',
  fontFamily:'DejaVu Sans',
  fontSize:64,
  fontColor:'#ffffff',
  textAlign:'center',
  textX:50,
  textY:50,
  bold:false,
  outlineWidth:0,
  outlineColor:'#000000',
  shadow:false,
  background:false,
  backgroundColor:'#000000',
  fadeIn:0,
  fadeOut:0
 };
 state.clips.push(clip);
 state.selected=clip.id;
 render();
 msg('Text title added');
}
function addTrack(type){
 snapshot();
 const same=state.tracks.filter(t=>t.type===type).length;
 const id=Math.max(-1,...state.tracks.map(t=>t.id))+1;
 insertTrackByType({id,name:`${type.toUpperCase()} ${same+1}`,type});
 render();
 msg(`${type} track added`);
}
function addMarker(){snapshot();state.markers.push({time:state.playhead,name:`Marker ${state.markers.length+1}`});state.markers.sort((a,b)=>a.time-b.time);renderTimeline();msg('Marker added')}
function duplicateSelected(){
 const sel=selClips();
 if(!sel.length)return;
 snapshot();
 const minStart=Math.min(...sel.map(c=>c.start));
 const span=Math.max(...sel.map(c=>c.start+c.duration))-minStart;
 const copies=sel.map(c=>({
  ...c,
  id:crypto.randomUUID(),
  start:c.start+span,
  keyframes:Array.isArray(c.keyframes)?c.keyframes.map(k=>({...k})):[]
 }));
 state.clips.push(...copies);
 setSelection(copies.map(c=>c.id));
 render();
 msg(copies.length>1?copies.length+' clips duplicated':'Clip duplicated');
}
function rippleDelete(){
 const sel=selClips();
 if(!sel.length)return;
 snapshot();
 const ids=new Set(sel.map(c=>c.id));
 // Overlapping selected clips (e.g. on different tracks) count as one gap.
 const gaps=[];
 sel.map(c=>[c.start,c.start+c.duration]).sort((x,y)=>x[0]-y[0]).forEach(([s,e])=>{
  const last=gaps.at(-1);
  if(last&&s<last[1]-1e-6)last[1]=Math.max(last[1],e);else gaps.push([s,e]);
 });
 let clips=state.clips.filter(c=>!ids.has(c.id));
 for(const [s,e] of gaps.reverse()){
  const d=e-s;
  clips=clips.map(x=>x.start>=e-1e-6?{...x,start:Math.max(0,x.start-d)}:x);
 }
 state.clips=clips;
 setSelection([]);
 render();
 msg(sel.length>1?'Ripple delete applied to '+sel.length+' clips':'Ripple delete applied');
}
// ---- Clipboard for clips (in-app): copy, cut and paste at the playhead, keeping relative offsets and tracks.
let clipClipboard=null;
function copySelected(){
 const sel=selClips();
 if(!sel.length){msg('Select clips to copy');return false}
 const minStart=Math.min(...sel.map(c=>c.start));
 clipClipboard=sel.map(c=>({clip:JSON.parse(JSON.stringify(c)),offset:c.start-minStart}));
 msg(sel.length+' clip(s) copied');
 return true;
}
function cutSelected(){if(copySelected())deleteSelected()}
function pasteClips(){
 if(!clipClipboard||!clipClipboard.length){msg('Clipboard is empty');return}
 const created=[];
 let skipped=0;
 for(const {clip,offset} of clipClipboard){
  const needsMedia=clip.type!=='color'&&clip.type!=='text';
  if(needsMedia&&!state.media.some(m=>m.path===clip.mediaPath)){skipped++;continue}
  const requiredType=clip.type==='audio'?'audio':clip.type==='text'?'text':'video';
  let track=state.tracks.find(t=>t.id===clip.trackId&&t.type===requiredType)||state.tracks.find(t=>t.type===requiredType);
  if(!track){skipped++;continue}
  created.push({...JSON.parse(JSON.stringify(clip)),id:crypto.randomUUID(),trackId:track.id,start:state.playhead+offset});
 }
 if(!created.length){msg('Nothing to paste (media or tracks missing)');return}
 snapshot();
 state.clips.push(...created);
 setSelection(created.map(c=>c.id));
 render();
 msg(created.length+' clip(s) pasted'+(skipped?' · '+skipped+' skipped':''));
}
let pendingDeleteTrackId=null;

function closeDeleteTrackModal(){
 $('#delete-track-modal').classList.add('hidden');
 pendingDeleteTrackId=null;
}

function openDeleteTrackModal(id){
 const tr=state.tracks.find(t=>t.id===id);
 if(!tr)return;
 pendingDeleteTrackId=id;
 $('#delete-track-message').textContent=`Delete ${tr.name} and all its clips?`;
 $('#delete-track-modal').classList.remove('hidden');
 $('#delete-track-no').focus();
}

function deleteTrack(id){
 const tr=state.tracks.find(t=>t.id===id);
 if(!tr)return;
 snapshot();
 state.clips=state.clips.filter(c=>c.trackId!==id);
 state.tracks=state.tracks.filter(t=>t.id!==id);
 state.selected=null;
 render();
 msg(`${tr.name} deleted`);
}

$('#delete-track-no').addEventListener('click',closeDeleteTrackModal);

$('#delete-track-yes').addEventListener('click',()=>{
 const id=pendingDeleteTrackId;
 closeDeleteTrackModal();
 if(id!==null)deleteTrack(id);
});

$('#delete-track-modal').addEventListener('click',e=>{
 if(e.target.id==='delete-track-modal')closeDeleteTrackModal();
});

document.addEventListener('keydown',e=>{
 const modal=$('#delete-track-modal');
 if(!modal||modal.classList.contains('hidden'))return;
 if(e.key==='Escape'){
  e.preventDefault();
  e.stopPropagation();
  closeDeleteTrackModal();
 }
});

$('#tracks').addEventListener('contextmenu',e=>{
 const label=e.target.closest('.track-label');
 if(!label)return;
 e.preventDefault();
 openDeleteTrackModal(Number(label.closest('.track').dataset.track));
});

let renderBusy=false;
let renderStarting=false;

// ---- Export presets -------------------------------------------------------
// kind: video (MP4/MKV/WebM), audio (samo zvuk), gif (animirani GIF).
const RENDER_PRESETS=[
 {id:'custom',label:'Custom · project settings',kind:'video',formats:['mp4','mkv','webm'],note:'Uses the resolution and FPS of the project.'},
 {id:'youtube',label:'YouTube 1080p · MP4',kind:'video',formats:['mp4'],shortSide:1080,crf:18,quality:'high',note:'Shorter side 1080 px, high quality (CRF 18). The project aspect ratio is kept.'},
 {id:'web720',label:'Web 720p · small MP4',kind:'video',formats:['mp4'],shortSide:720,crf:24,quality:'balanced',note:'Shorter side 720 px, smaller file (CRF 24), good for sharing and the web.'},
 {id:'vertical',label:'Vertical 1080×1920 · TikTok / Reels / Shorts',kind:'video',formats:['mp4'],size:[1080,1920],crf:20,quality:'balanced',note:'Fixed 1080×1920.'},
 {id:'square',label:'Square 1080×1080 · MP4',kind:'video',formats:['mp4'],size:[1080,1080],crf:20,quality:'balanced',note:'Fixed 1080×1080.'},
 {id:'mp3',label:'Audio only · MP3 192 kbps',kind:'audio',formats:['mp3'],note:'Sound only: all audio clips and the sound of video clips.'},
 {id:'wav',label:'Audio only · WAV (lossless)',kind:'audio',formats:['wav'],note:'Sound only, no quality loss (large file).'},
 {id:'gif',label:'Animated GIF · 480 px, 15 FPS',kind:'gif',formats:['gif'],longEdge:480,gifFps:15,note:'Up to 60 seconds, no sound.'}
];
const FORMAT_LABELS={mp4:'MP4 · H.264 / AAC',mkv:'MKV · H.264 / AAC',webm:'WebM · VP9 / Opus',mp3:'MP3 · 192 kbps',wav:'WAV · PCM 16-bit',gif:'GIF · animated'};
let engineBeforePreset=null;

function renderPresetById(id){return RENDER_PRESETS.find(p=>p.id===id)||RENDER_PRESETS[0]}
function currentRenderPreset(){return renderPresetById($('#render-preset').value)}
function parseResolution(text){
 const m=String(text||'').match(/^\s*(\d+)\s*[×x]\s*(\d+)\s*$/i);
 return m?{w:Number(m[1]),h:Number(m[2])}:{w:1920,h:1080};
}
function evenInt(n){return Math.max(16,Math.round(n/2)*2)}
// Izlazna veličina za preset; custom = rezolucija projekta.
function presetResolution(preset,projW,projH){
 if(preset.size)return{w:preset.size[0],h:preset.size[1]};
 if(preset.shortSide){
  const s=preset.shortSide/Math.min(projW,projH);
  return{w:evenInt(projW*s),h:evenInt(projH*s)};
 }
 if(preset.longEdge){
  const s=preset.longEdge/Math.max(projW,projH);
  return{w:evenInt(projW*s),h:evenInt(projH*s)};
 }
 return{w:projW,h:projH};
}

function initRenderPresets(){
 const sel=$('#render-preset');
 if(!sel||sel.options.length)return;
 for(const p of RENDER_PRESETS){
  const o=document.createElement('option');
  o.value=p.id;o.textContent=p.label;sel.appendChild(o);
 }
}

function timelineSeconds(){
 let end=0;
 for(const c of state.clips){
  if(c.type==='audio')continue;
  end=Math.max(end,(Number(c.start)||0)+(Number(c.duration)||0));
 }
 return end;
}

function updateRenderQualityVisibility(){
 const label=$('#render-quality-label');
 const preset=currentRenderPreset();
 if(label)label.hidden=$('#render-engine').value!=='mlt'||preset.kind!=='video'||!!preset.quality;
}

function applyRenderPreset(){
 const preset=currentRenderPreset();
 const engine=$('#render-engine');
 const format=$('#render-format');
 const previous=format.value;
 format.innerHTML='';
 for(const f of preset.formats){
  const o=document.createElement('option');
  o.value=f;o.textContent=FORMAT_LABELS[f]||f;format.appendChild(o);
 }
 if(preset.formats.includes(previous))format.value=previous;
 format.disabled=preset.formats.length<2;

 if(preset.kind==='video'){
  if(engineBeforePreset!==null){engine.value=engineBeforePreset;engineBeforePreset=null}
  engine.disabled=false;
 }else{
  if(engineBeforePreset===null)engineBeforePreset=engine.value;
  engine.value='ffmpeg';
  engine.disabled=true;
 }
 updateRenderQualityVisibility();
 refreshRenderPresetNote();
}

function refreshRenderPresetNote(){
 const preset=currentRenderPreset();
 const proj=parseResolution($('#resolution').value);
 const out=presetResolution(preset,proj.w,proj.h);
 let text=preset.note||'';
 let warn=false;
 if(preset.kind!=='audio'&&preset.id!=='custom')text+=` Output: ${out.w} × ${out.h}.`;
 if(preset.id==='vertical'&&proj.w>proj.h){
  text+=' The project is landscape, so the video will get black bars. For a full vertical frame set the project resolution to 1080 × 1920.';
  warn=true;
 }
 if(preset.kind==='gif'&&timelineSeconds()>60){
  text+=` The timeline is ${timelineSeconds().toFixed(1)} s, but a GIF is limited to 60 s.`;
  warn=true;
 }
 const note=$('#render-preset-note');
 note.textContent=text;
 note.classList.toggle('warn',warn);
}

$('#render-preset').addEventListener('change',applyRenderPreset);
$('#render-engine').addEventListener('change',updateRenderQualityVisibility);

// Tekst klipovi imaju veličine u pikselima projekta; pri drugoj izlaznoj rezoluciji se skaliraju.
function clipsForOutput(clips,ratio,renderer){
 if(Math.abs(ratio-1)<1e-6)return clips;
 return clips.map(c=>{
  if(c.type!=='text')return c;
  const copy={...c};
  if(Number.isFinite(Number(c.fontSize)))copy.fontSize=Math.max(1,Math.round(Number(c.fontSize)*ratio));
  if(Number.isFinite(Number(c.outlineWidth))){
   let w=Math.round(Number(c.outlineWidth)*ratio*10)/10;
   // MLT qtext ograničava outline na 3 px: ne dozvoli da skaliranje samo napravi upozorenje koje blokira izvoz.
   if(renderer==='mlt'&&Number(c.outlineWidth)<=3)w=Math.min(w,3);
   copy.outlineWidth=w;
  }
  return copy;
 });
}

// Tačno ono što UI šalje main procesu (koristi se i u testovima).
function buildRenderRequest(filePath){
 const preset=currentRenderPreset();
 const proj=parseResolution($('#resolution').value);
 const out=presetResolution(preset,proj.w,proj.h);
 const ratio=Math.min(out.w/proj.w,out.h/proj.h);
 const kind=preset.kind;
 return{
  mode:kind==='video'?'video':kind,
  outputPath:filePath,
  renderer:kind==='video'?$('#render-engine').value:'ffmpeg',
  renderQuality:preset.quality||$('#render-quality').value,
  crf:preset.crf,
  gifFps:preset.gifFps,
  projectName:state.projectName,
  clips:clipsForOutput(state.clips,ratio,kind==='video'?$('#render-engine').value:'ffmpeg'),
  tracks:state.tracks,
  fps:Number($('#fps').value),
  resolution:`${out.w} × ${out.h}`
 };
}

function resetRenderButton(){
 renderBusy=false;
 renderStarting=false;
 $('#render-start').disabled=false;
 $('#render-start').textContent='Start Render';
 $('#render-cancel').textContent='Close';
}

function openRender(){
 initRenderPresets();
 const resolution=$('#resolution').value;
 const fps=Number($('#fps').value);
 $('#render-project-info').textContent='Project output: '+resolution+' · '+fps+' FPS';
 $('#render-modal').classList.remove('hidden');
 applyRenderPreset();
 $('#render-status').textContent='Ready to render';
 $('#render-progress-bar').style.width='0%';
 $('#render-start').disabled=false;
 $('#render-start').textContent='Start Render';
 $('#render-cancel').textContent='Cancel';
}

$('#render-close').onclick=()=>{
 if(!renderBusy&&!renderStarting)$('#render-modal').classList.add('hidden');
};

$('#render-start').onclick=async()=>{
 if(renderBusy||renderStarting)return;

 renderStarting=true;
 $('#render-start').disabled=true;
 $('#render-start').textContent='Choose output location…';

 try{
  const format=$('#render-format').value;
  const preset=currentRenderPreset();
  if(preset.kind==='video'&&$('#render-engine').value==='mlt'&&format!=='mp4'){
   throw new Error('The MLT renderer currently supports MP4 only. Select MP4 or switch to the FFmpeg renderer.');
  }
  const selection=await window.veggix.chooseRenderPath(`${$('#render-name').value||'Veggix-Export'}.${format}`);
  if(!selection || !selection.filePath){
   $('#render-status').textContent='Export cancelled.';
   return;
  }
  const {filePath}=selection;

  renderStarting=false;
  renderBusy=true;
  $('#render-start').textContent='Rendering…';
  $('#render-cancel').textContent='Stop render';
  $('#render-status').textContent='Rendering…';

  const result=await window.veggix.renderProject(buildRenderRequest(filePath));

  $('#render-progress-bar').style.width='100%';
  $('#render-status').textContent=`Completed: ${result.outputPath}`;
  msg('Render completed');
 }catch(err){
  $('#render-status').textContent=err.message;
  msg('Render failed');
 }finally{
  resetRenderButton();
 }
};

$('#render-cancel').onclick=async()=>{
 if(renderBusy){
  try{
   await window.veggix.cancelRender();
   $('#render-status').textContent='Stopping render…';
  }catch(err){
   $('#render-status').textContent=err.message;
  }
 }else if(!renderStarting){
  $('#render-modal').classList.add('hidden');
 }
};

initPreviewVolumeControl();
$('#render-preview-btn').addEventListener('click',createRenderPreview);

window.veggix.onRenderPreviewProgress(data=>{
 setRenderPreviewButton('Rendering Preview… '+data.time,true,'rendering');
});

window.veggix.onRenderProgress(data=>{
 $('#render-status').textContent=`Rendering… ${data.time}${Number.isFinite(data.percent)?` · ${data.percent}%`:''}`;
 if(Number.isFinite(data.percent))$('#render-progress-bar').style.width=data.percent+'%';
});
document.addEventListener('click',e=>{let b=e.target.closest('[data-action]');if(!b)return;({'add-color':addColor,import:importMedia,save,open:openProject,new:newProject,undo,redo,split,delete:deleteSelected,duplicate:duplicateSelected,ripple:rippleDelete,zoomin:()=>setTimelineZoom(Math.min(2000,state.zoom*1.25)),zoomout:()=>setTimelineZoom(Math.max(25,state.zoom/1.25)),export:openRender,'add-video-track':()=>addTrack('video'),'add-audio-track':()=>addTrack('audio'),'add-text':addTextClip,marker:addMarker,'clear-cache':clearMediaCache}[b.dataset.action]||(()=>{}))()});
$('#media-search').addEventListener('input',renderMedia);document.getElementById('proxy-toggle').addEventListener('change',()=>{seek(state.playhead);msg(proxyEnabled()?'Proxy preview on':'Proxy preview off (original files)')});$('#media-filter').addEventListener('change',renderMedia);$('#play-btn').onclick=togglePlay;$('#stop-btn').onclick=stop;$('#to-start').onclick=()=>seek(0);$('#to-end').onclick=()=>seek(duration());$('#prev-edit').onclick=()=>seekEditPoint(-1);$('#next-edit').onclick=()=>seekEditPoint(1);$('#fps').onchange=e=>{state.fps=Number(e.target.value);if(invalidateRenderPreviewIfChanged())previewAtPlayhead();renderTimeline();};
$('#resolution').onchange=()=>{
 if(invalidateRenderPreviewIfChanged())previewAtPlayhead();
 fitPreviewFrame();
 renderTitleOverlay();
};$('#timeline-inner').addEventListener('click',e=>{
 if(e.target.closest('.clip'))return;
 const r=$('#timeline-inner').getBoundingClientRect();
 const t=Math.max(0,(e.clientX-r.left-75)/pxPerSec());
 seek(e.shiftKey?t:snapTime(t));
});
{
 const ruler=$('#ruler');
 let dragging=false;
 let selecting=false;
 let rangeAnchor=0;
 const timeAt=e=>{
  const r=$('#timeline-inner').getBoundingClientRect();
  return Math.max(0,Math.min(duration(),(e.clientX-r.left-75)/pxPerSec()));
 };
 const move=e=>{
  if(selecting){
   const t=e.altKey?timeAt(e):snapTime(timeAt(e));
   state.range={start:Math.min(rangeAnchor,t),end:Math.max(rangeAnchor,t)};
   updateRangeOverlay();
   return;
  }
  if(!dragging)return;
  const r=$('#timeline-inner').getBoundingClientRect();
  const t=Math.max(0,(e.clientX-r.left-75)/pxPerSec());
  seek(e.shiftKey?t:snapTime(t));
 };
 ruler.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  ruler.setPointerCapture(e.pointerId);
  e.preventDefault();
  if(e.shiftKey){
   // Shift + drag on the ruler selects the part of the timeline for Render Preview.
   selecting=true;
   rangeAnchor=e.altKey?timeAt(e):snapTime(timeAt(e));
   state.range={start:rangeAnchor,end:rangeAnchor};
   return;
  }
  dragging=true;
  move(e);
 });
 ruler.addEventListener('pointermove',move);
 const end=()=>{
  dragging=false;
  if(selecting){
   selecting=false;
   if(!previewRangeBounds())state.range=null;
   rangeChanged();
  }
 };
 ruler.addEventListener('pointerup',end);
 ruler.addEventListener('pointercancel',end);
 ruler.addEventListener('dblclick',e=>{if(!e.shiftKey)clearRange()});
}
const secondsInput=$('#playhead-seconds');
function applySecondsInput(){const value=Number(secondsInput.value);if(Number.isFinite(value))seek(Math.max(0,Math.min(duration(),value)));secondsInput.value=String(Math.floor(state.playhead));}
secondsInput.addEventListener('change',applySecondsInput);
secondsInput.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();applySecondsInput();secondsInput.blur();}});
document.addEventListener('keydown',e=>{
 if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){
  // Ctrl+D duplicira izabrani klip i dok je fokus u polju (npr. u polju za tekst).
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='d'&&selClips().length){
   e.preventDefault();
   document.activeElement.blur();
   duplicateSelected();
  }
  return;
 }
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
  seekFrame(currentFrameIndex()+(e.key==='ArrowRight'?1:-1));
  $('#play-state').textContent='FRAME STEP';
  return;
 }
 if(e.code==='Space'){e.preventDefault();togglePlay()}
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='i')setRangeEdge('start');
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='o')setRangeEdge('end');
 if(e.key.toLowerCase()==='s'&&!e.ctrlKey&&!e.metaKey)split();
 if(e.key==='Delete'||e.key==='Backspace')deleteSelected();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();duplicateSelected()}
 if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey)addMarker();
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();copySelected()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='x'){e.preventDefault();cutSelected()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();pasteClips()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();selectAllClips()}
 if(e.key==='Escape')setSelection([]);
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();save()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo()}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo()}
});
// Rubber-band selection: drag on an empty part of a track to select every clip the box touches (Ctrl adds).
$('#tracks').addEventListener('pointerdown',e=>{
 if(e.button!==0||!e.target.classList.contains('track-lane'))return;
 e.preventDefault();
 const additive=e.ctrlKey||e.metaKey;
 const base=additive?selIds():[];
 const x0=e.clientX,y0=e.clientY;
 let box=null,active=false,lastKey='';
 const move=ev=>{
  if(!active&&Math.hypot(ev.clientX-x0,ev.clientY-y0)<4)return;
  active=true;
  if(!box){box=document.createElement('div');box.className='rubber-band';document.body.appendChild(box)}
  const l=Math.min(x0,ev.clientX),t=Math.min(y0,ev.clientY),w=Math.abs(ev.clientX-x0),h=Math.abs(ev.clientY-y0);
  box.style.left=l+'px';box.style.top=t+'px';box.style.width=w+'px';box.style.height=h+'px';
  const hit=[...document.querySelectorAll('#tracks .clip')].filter(n=>{
   const r=n.getBoundingClientRect();
   return r.right>l&&r.left<l+w&&r.bottom>t&&r.top<t+h;
  }).map(n=>n.dataset.id);
  const ids=[...base,...hit];
  const key=ids.join('|');
  if(key!==lastKey){lastKey=key;setSelection(ids)}
 };
 const up=()=>{
  document.removeEventListener('pointermove',move);
  if(box)box.remove();
  if(!active&&!additive)setSelection([]);
 };
 document.addEventListener('pointermove',move);
 document.addEventListener('pointerup',up,{once:true});
});
render();
// Prosleđuje greške iz prozora u log fajl (userData/logs/veggix.log).
window.addEventListener('error',e=>{try{window.veggix.log('error',(e.message||'error')+' @ '+(e.filename||'')+':'+(e.lineno||''))}catch(_){}});
window.addEventListener('unhandledrejection',e=>{try{window.veggix.log('error','Unhandled rejection: '+(e.reason&&e.reason.stack||e.reason))}catch(_){}});
/* RENDER PREVIEW RANGE — select part of the timeline (Shift+drag on the ruler, or I / O at the playhead) */
function updateRangeOverlay(){
 const inner=$('#timeline-inner');
 if(!inner)return;
 let band=$('#range-overlay');
 if(!band){
  band=document.createElement('div');
  band.id='range-overlay';
  band.className='range-overlay';
  inner.appendChild(band);
 }
 const r=state.range;
 const valid=r&&Math.abs(r.end-r.start)>0;
 band.style.display=valid?'block':'none';
 if(valid){
  const a=Math.min(r.start,r.end),b=Math.max(r.start,r.end);
  band.style.left=(75+a*pxPerSec())+'px';
  band.style.width=Math.max(1,(b-a)*pxPerSec())+'px';
 }
 const chip=$('#range-chip');
 const bounds=previewRangeBounds();
 if(chip){
  chip.classList.toggle('hidden',!bounds);
  if(bounds)chip.textContent='Range '+fmt(bounds.start).slice(3)+' – '+fmt(bounds.end).slice(3)+'  ✕';
 }
}
function rangeChanged(){
 const wasActive=invalidateRenderPreviewIfChanged();
 const button=$('#render-preview-btn');
 if(button&&button.dataset.state==='idle'&&!button.disabled)button.textContent=idleRenderPreviewLabel();
 updateRangeOverlay();
 if(wasActive)previewAtPlayhead();
}
function clearRange(){
 if(!state.range)return;
 state.range=null;
 rangeChanged();
 msg('Preview range cleared');
}
function setRangeEdge(edge){
 if(!state.clips.length)return;
 const r=state.range?{...state.range}:{start:0,end:duration()};
 if(edge==='start'){
  r.start=state.playhead;
  if(r.end-r.start<0.05)r.end=duration();
 }else{
  r.end=state.playhead;
  if(r.end-r.start<0.05)r.start=0;
 }
 if(r.end-r.start<0.05){msg('Move the playhead first, the range would be empty');return}
 state.range=r;
 rangeChanged();
 msg('Preview range '+fmt(r.start).slice(3)+' – '+fmt(r.end).slice(3)+' · Render Preview renders only this part (Shift+drag on the ruler, I / O, double-click the ruler to clear)');
}
document.addEventListener('DOMContentLoaded',updateRangeOverlay);
{const chip=document.getElementById('range-chip');if(chip)chip.addEventListener('click',clearRange)}

/* UNSAVED CHANGES — ask before the window is closed */
function projectSignature(){
 return JSON.stringify({clips:state.clips,media:state.media,tracks:state.tracks,markers:state.markers,fps:$('#fps').value,resolution:$('#resolution').value});
}
let savedSignature=null;
function markProjectSaved(){savedSignature=projectSignature()}
function projectIsDirty(){return savedSignature!==null&&projectSignature()!==savedSignature}
let closeDialogOpen=false;
window.veggix.onCloseRequested(async()=>{
 window.veggix.closeAck();
 if(closeDialogOpen)return;
 if(!projectIsDirty()){window.veggix.closeNow();return}
 closeDialogOpen=true;
 try{
  const choice=await window.veggix.confirmUnsaved();
  if(choice==='save'){
   if(await save())window.veggix.closeNow();
  }else if(choice==='discard'){
   window.veggix.closeNow();
  }
 }finally{closeDialogOpen=false}
});

// Lightweight crash-recovery snapshot (media references remain on their original disk paths).
const RECOVERY_KEY='veggix-vegas-autosave-v04';
function autosave(){try{localStorage.setItem(RECOVERY_KEY,JSON.stringify({format:'veggix-vegas',version:4,projectName:state.projectName,media:state.media,clips:state.clips,tracks:state.tracks,markers:state.markers,fps:state.fps,resolution:$('#resolution').value,updatedAt:Date.now()}));}catch(e){msg('Autosave unavailable: storage limit reached')}}
setInterval(autosave,15000);
markProjectSaved();
let recoveredSession=false;
try{
 const recovery=JSON.parse(localStorage.getItem(RECOVERY_KEY)||'null');
 if(recovery&&recovery.clips&&recovery.clips.length&&confirm('Recover the last autosaved Veggix Home session?')){
  state.media=recovery.media||[];
  state.clips=(recovery.clips||[]).map(c=>({volume:1,brightness:0,contrast:1,saturation:1,sharpen:0,grayscale:0,sepia:0,vignette:0,fadeIn:0,fadeOut:0,audioFadeIn:0,audioFadeOut:0,transition:'none',...c}));
  state.tracks=recovery.tracks||state.tracks;
  state.markers=recovery.markers||[];
  state.projectName=recovery.projectName||'Recovered project';
  state.fps=recovery.fps||25;
  $('#fps').value=state.fps;
  if(recovery.resolution)setResolutionOption(recovery.resolution);
  render();
  fitPreviewFrame();
  msg('Session recovered');
  prepareAllMedia();
  recoveredSession=true;
 }
}catch(e){}
if(!recoveredSession)openProjectSettings('startup');
