import {KokoroTTS,env} from '@uzen/kokoro-js';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const dir=process.argv[2]||'/tmp/kokoro-model';
env.allowLocalModels=true;
console.log('Loading real Mandarin model',dir);
const start=performance.now();
const tts=await KokoroTTS.from_pretrained(dir,{device:'cpu',dtype:'q8',voicePath:dir+'/voices'});
console.log('Initialized in',Math.round(performance.now()-start),'ms');
for(const [text,voice] of [['今天的天气很好。','zf_001'],['我们来学习中文。','zm_010']]){
 const t=performance.now(),a=await tts.generate(text,{voice,speed:.9});
 assert.ok(a.audio instanceof Float32Array);assert.equal(a.sampling_rate,24000);
 let sum=0,peak=0;for(const x of a.audio){assert.ok(Number.isFinite(x));sum+=x*x;peak=Math.max(peak,Math.abs(x));}
 const rms=Math.sqrt(sum/a.audio.length);assert.ok(a.audio.length>12000&&rms>.001&&peak>.01);
 console.log(JSON.stringify({text,voice,samples:a.audio.length,duration:a.audio.length/24000,rms,peak,ms:Math.round(performance.now()-t)}));
}
