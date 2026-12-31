import assert from 'node:assert/strict';
import {initial,transition,inspectPCM,encodeWav} from '../dist/local-speech/audio-core.mjs';
const key=x=>JSON.stringify(x),todo=[initial()],seen=new Set([key(todo[0])]);let edges=0;
const events=['GENERATE','STOP','LOADED','PCM','PLAY','PLAYING','ENDED','BLOCKED','PAUSE','FAIL'];
for(let i=0;i<todo.length;i++)for(const type of events)for(let token=0;token<=2;token++){
 const s=todo[i];if(['GENERATE','STOP'].includes(type)&&s.token===2)continue;
 const n=transition(s,{type,token});edges++;
 if(!['GENERATE','STOP'].includes(type)&&token!==s.token)assert.equal(s,n);
 if(['starting','playing','completed'].includes(n.phase))assert.ok(n.hasAudio);
 if(n.phase==='completed'&&n!==s){assert.equal(s.phase,'playing');assert.equal(type,'ENDED')}
 if(n.hasAudio&&!s.hasAudio){assert.equal(type,'PCM');assert.equal(s.phase,'generating')}
 const k=key(n);if(!seen.has(k)){seen.add(k);todo.push(n)}
}
assert.throws(()=>inspectPCM(new Float32Array(24000),24000),/silent/);
const malformed=new Float32Array(24000);malformed[5]=NaN;assert.throws(()=>inspectPCM(malformed,24000),/Non-finite/);
const wave=new Float32Array(24000);for(let i=0;i<wave.length;i++)wave[i]=.15*Math.sin(i*.07);
const metrics=inspectPCM(wave,24000);assert.equal(metrics.duration,1);const wav=encodeWav(wave,24000),dv=new DataView(wav.buffer);
assert.equal(Buffer.from(wav.slice(0,4)).toString(),'RIFF');assert.equal(dv.getUint32(24,true),24000);assert.equal(dv.getUint32(40,true),48000);assert.equal(wav.length,48044);
console.log('Local synthesis lifecycle:',seen.size,'states,',edges,'transitions; waveform silence, bounds, finite samples and WAV encoding verified.');
// Actual UI/controller adapter; only the worker and media output are mocked.
class El{constructor(){this.value='';this.hidden=false;this.disabled=false;this.dataset={};this.textContent='';this.width=760;this.height=120}removeAttribute(){}getContext(){return {clearRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}}}}
const els=new Map(),$=id=>{if(!els.has(id))els.set(id,new El());return els.get(id)};
globalThis.document={getElementById:$};globalThis.window={addEventListener(){}};
let worker,media,behavior='play';
globalThis.Worker=class{constructor(){worker=this}postMessage(m){this.sent=m}terminate(){this.dead=true}emit(m){this.onmessage({data:{token:this.sent.token,...m}})}};
globalThis.Audio=class{constructor(src){media=this;this.src=src;this.ended=false}play(){if(behavior==='block')return Promise.reject(Error('blocked'));if(behavior!=='missing-playing')this.onplaying?.();return Promise.resolve()}pause(){this.onpause?.()}removeAttribute(){}};
$('text').value='我去过西安。';$('voice').value='zm_010';$('backend').value='wasm';$('speed').value='.9';
await import('../dist/local-speech/app.mjs');
assert.equal($('status').dataset.phase,'idle');$('generate').onclick();assert.equal($('status').dataset.phase,'loading');
const first=worker;worker.emit({type:'loaded',loadMs:1000});assert.equal($('status').dataset.phase,'generating');
worker.emit({type:'pcm',samples:wave,rate:24000,generationMs:250,backend:'wasm',dtype:'q8'});assert.equal($('status').dataset.phase,'playing');assert.equal($('duration').textContent,'1.00s');assert.equal($('output').hidden,false);
media.ended=true;media.onended();assert.equal($('status').dataset.phase,'completed');assert.equal($('play').disabled,false);
$('play').onclick();assert.equal($('status').dataset.phase,'playing');$('stop').onclick();assert.equal($('status').dataset.phase,'idle');assert.ok(first.dead);first.emit({type:'loaded'});assert.equal($('status').dataset.phase,'idle');
$('generate').onclick();worker.emit({type:'loaded',loadMs:0});worker.emit({type:'pcm',samples:new Float32Array(24000),rate:24000,generationMs:1});assert.equal($('status').dataset.phase,'error');assert.equal($('output').hidden,true);
behavior='block';$('generate').onclick();worker.emit({type:'loaded',loadMs:0});worker.emit({type:'pcm',samples:wave,rate:24000,generationMs:250,backend:'wasm',dtype:'q8'});await Promise.resolve();assert.equal($('status').dataset.phase,'ready');assert.equal($('play').disabled,false);
behavior='play';$('play').onclick();assert.equal($('status').dataset.phase,'playing');$('stop').onclick();assert.equal($('status').dataset.phase,'idle');
console.log('Actual controller handlers: generated WAV, play/end, replay, blocked autoplay, silence rejection, cancellation and stale worker events verified.');

// Validated generated audio with missing playing event: use media time.
behavior='missing-playing';$('generate').onclick();worker.emit({type:'loaded',loadMs:0});worker.emit({type:'pcm',samples:wave,rate:24000,generationMs:200,backend:'wasm',dtype:'q8'});assert.equal($('status').dataset.phase,'starting');media.currentTime=.25;media.paused=false;media.ontimeupdate();assert.equal($('status').dataset.phase,'playing');media.currentTime=1;media.onended();assert.equal($('status').dataset.phase,'completed');$('stop').onclick();
console.log('Missing media playing event recovered using actual media position.');
