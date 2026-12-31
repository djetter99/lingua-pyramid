import {initial,transition,inspectPCM,encodeWav} from './audio-core.mjs';
const $=id=>document.getElementById(id);
let state=initial(),worker=null,workerBackend='',player=null,url=null,loadMs=0,timeout=null;
const phases={idle:'Ready to generate.',loading:'Loading model and runtime…',generating:'Generating Mandarin waveform…',ready:'Audio generated. Press Play to listen.',starting:'Starting audio playback…',playing:'Playing generated audio',completed:'Playback finished. You can listen again.',error:'Generation or playback failed.'};
function paint(message){$('status').dataset.phase=state.phase;$('status').textContent=message||phases[state.phase];const busy=['loading','generating','starting','playing'].includes(state.phase);$('generate').disabled=busy;$('play').disabled=!state.hasAudio||busy;$('stop').disabled=state.phase==='idle';$('output').hidden=!state.hasAudio;$('progress').hidden=state.phase!=='loading';}
function dispatch(type,token=state.token,message){const next=transition(state,{type,token});if(next===state)return false;state=next;paint(message);return true}
function killWorker(){worker?.terminate();worker=null;workerBackend=''}
function clearTimer(){clearTimeout(timeout);timeout=null}
function dropAudio(){if(player){player.onplaying=player.ontimeupdate=player.onended=player.onerror=player.onpause=null;player.pause();player.removeAttribute('src');player=null}if(url){URL.revokeObjectURL(url);url=null}}
function stop(){dispatch('STOP');clearTimer();killWorker();dropAudio()}
function fail(token,message){if(token!==state.token)return;clearTimer();if(dispatch('FAIL',token,message)){killWorker();dropAudio()}}
function showWave(samples){const c=$('wave'),ctx=c.getContext('2d');if(!ctx)return;const w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.strokeStyle='#2a8875';ctx.beginPath();const step=Math.max(1,Math.floor(samples.length/w));for(let x=0;x<w;x++){let min=0,max=0;for(let y=x*step;y<Math.min(samples.length,(x+1)*step);y++){min=Math.min(min,samples[y]);max=Math.max(max,samples[y])}ctx.moveTo(x,h/2-min*h*.47);ctx.lineTo(x,h/2-max*h*.47)}ctx.stroke()}
function play(){
 const token=state.token;if(!player||!dispatch('PLAY',token))return;
 const a=player;try{a.currentTime=0;const p=a.play();p?.catch(e=>{if(token===state.token&&a===player&&dispatch('BLOCKED',token,'Audio is ready. Press Play generated audio to allow playback.'))clearTimer()});
 if(state.phase==='starting')timeout=setTimeout(()=>{if(token===state.token&&a===player&&dispatch('BLOCKED',token,'Playback has not started. Tap Play generated audio.'))a.pause()},7000);
 }catch{dispatch('BLOCKED',token,'Audio is ready. Press Play generated audio.')}
}
function receive(m){
 if(m.token!==state.token)return;
 if(m.type==='stage'&&state.phase==='loading')paint(m.message);
 if(m.type==='progress'&&state.phase==='loading'){
  const p=$('progress');if(m.total>0){p.max=m.total;p.value=m.loaded;paint('Downloading '+(m.file.split('/').pop()||'model')+' · '+(m.loaded/1048576).toFixed(1)+' / '+(m.total/1048576).toFixed(1)+' MiB')}else{p.removeAttribute('value');paint('Preparing model files…')}
 }
 if(m.type==='loaded'){loadMs=m.loadMs;dispatch('LOADED',m.token,'Model ready. Generating the sentence…')}
 if(m.type==='error'){fail(m.token,m.message+' Try the other compute option, or reload and try again.');return}
 if(m.type!=='pcm'||state.phase!=='generating')return;
 try{
  const metrics=inspectPCM(m.samples,m.rate),wav=encodeWav(m.samples,m.rate);
  clearTimer();dropAudio();url=URL.createObjectURL(new Blob([wav],{type:'audio/wav'}));player=new Audio(url);
  const a=player,token=m.token;
  const observedPlaying=()=>{if(token===state.token&&a===player&&state.phase==='starting'){clearTimer();dispatch('PLAYING',token)}};
  a.onplaying=observedPlaying;
  // Some hosts omit the playing event. Advancing media time on this
  // validated, non-silent waveform is independent evidence of playback.
  a.ontimeupdate=()=>{if(!a.paused&&a.currentTime>.05)observedPlaying()};
  a.onended=()=>{if(token===state.token&&a===player){if(a.currentTime>.05)observedPlaying();dispatch('ENDED',token)}};

  a.onpause=()=>{if(token===state.token&&a===player&&!a.ended)dispatch('PAUSE',token)};
  a.onerror=()=>{if(token===state.token&&a===player)fail(token,'The generated WAV could not play on this device.')};
  $('duration').textContent=metrics.duration.toFixed(2)+'s';$('genTime').textContent=(m.generationMs/1000).toFixed(2)+'s';$('peak').textContent=metrics.peak.toFixed(3);$('loadTime').textContent=(loadMs/1000).toFixed(2)+'s';$('details').textContent=m.backend.toUpperCase()+' · '+m.dtype+' · '+metrics.rate+' Hz · RMS '+metrics.rms.toFixed(4)+' · '+(m.generationMs/1000/metrics.duration).toFixed(2)+'× real-time generation cost';
  $('saveAudio').href=url;showWave(m.samples);dispatch('PCM',token);play();
 }catch(e){fail(m.token,String(e.message||e))}
}
function generate(){
 const text=$('text').value.trim(),backend=$('backend').value;if(!text||text.length>140){paint('Enter a short Mandarin sentence (1–140 characters).');return}
 clearTimer();dropAudio();if(worker&&workerBackend!==backend)killWorker();
 dispatch('GENERATE');$('progress').removeAttribute('value');
 try{
  if(!worker){worker=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});workerBackend=backend;const owned=worker;worker.onmessage=e=>{if(owned===worker)receive(e.data)};worker.onerror=e=>{if(owned===worker)fail(state.token,'Speech worker failed: '+(e.message||'runtime or memory unavailable'))};worker.onmessageerror=()=>{if(owned===worker)fail(state.token,'Speech worker returned invalid data')}}
  const token=state.token;worker.postMessage({token,text,voice:$('voice').value,speed:Number($('speed').value),backend});
  timeout=setTimeout(()=>fail(token,'Model download or synthesis timed out. Try again on Wi-Fi or use the other compute option.'),240000);
 }catch(e){fail(state.token,String(e.message||e))}
}
function sample(text,voice){$('text').value=text;$('voice').value=voice;updateText()}
function updateText(){$('charCount').textContent=$('text').value.length+' / 140'}
$('sampleA').onclick=()=>sample('今天的天气很好。','zf_001');
$('sampleB').onclick=()=>sample('我们来学习中文。','zm_010');
$('text').oninput=updateText;$('speed').oninput=()=>$('speedValue').textContent=Number($('speed').value).toFixed(2)+'×';
$('backend').onchange=()=>$('downloadNote').textContent=$('backend').value==='webgpu'?'First load downloads approximately 166 MB of model weights, plus runtime assets. WebGPU must be supported by the browser.':'First load downloads approximately 127 MB of model weights, plus runtime assets; subsequent runs may reuse the browser cache. Wi-Fi recommended.';
$('generate').onclick=generate;$('play').onclick=play;$('stop').onclick=stop;
window.addEventListener('pagehide',stop);updateText();paint('Ready to generate. Nothing downloads until you start.');
