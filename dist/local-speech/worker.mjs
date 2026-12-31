// The worker has no access to the tutor's DOM or learning-memory localStorage.
// Model and voice weights are public static files, not a remote synthesis API.
import {KokoroTTS,env} from './vendor/kokoro.web.js';
import {inspectPCM} from './audio-core.mjs';
const model='onnx-community/Kokoro-82M-v1.1-zh-ONNX';
const revision='6cc0f0d2ebe369a68b0df87c2b65c1af8c0ac3e3';
const base='https://huggingface.co/'+model;
const originalFetch=globalThis.fetch.bind(globalThis);
// The upstream wrapper does not expose revision; restrict its fetch for this
// model to a known immutable snapshot. All inference continues locally.
globalThis.fetch=(input,init)=>{
 const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
 const prefix=base+'/resolve/main/';
 if(url?.startsWith(prefix)){
  const pinned=base+'/resolve/'+revision+'/'+url.slice(prefix.length);
  return originalFetch(input instanceof Request?new Request(pinned,input):pinned,init);
 }
 return originalFetch(input,init);
};
env.allowLocalModels=false;
let engine=null,engineKey='',busy=false;
const tell=(token,type,extra={})=>postMessage({token,type,...extra});
self.onmessage=async ({data:m})=>{
 const {token,text,voice,speed,backend}=m||{};
 if(busy||!Number.isInteger(token)||typeof text!=='string'||text.length>140||!text.trim()||!['zf_001','zm_010'].includes(voice)||!Number.isFinite(speed)||speed<.5||speed>1.3||!['wasm','webgpu'].includes(backend))return;
 busy=true;const start=performance.now();
 try{
  const dtype=backend==='webgpu'?'q4f16':'q8';
  if(!engine||engineKey!==backend){
   tell(token,'stage',{message:'Loading '+backend.toUpperCase()+' runtime and Mandarin model'});
   if(backend==='webgpu'&&!navigator.gpu)throw Error('WebGPU is not available in this browser. Select CPU / WASM.');
   engine=await KokoroTTS.from_pretrained(model,{device:backend,dtype,voicePath:base+'/resolve/'+revision+'/voices',progress_callback:p=>{
    tell(token,'progress',{status:p.status,file:String(p.file||''),loaded:Number(p.loaded)||0,total:Number(p.total)||0,progress:Number.isFinite(p.progress)?p.progress:null});
   }});
   engineKey=backend;
  }
  tell(token,'loaded',{loadMs:Math.round(performance.now()-start),backend,dtype});
  const t=performance.now(),audio=await engine.generate(text,{voice,speed});
  const samples=new Float32Array(audio.audio),rate=audio.sampling_rate,metrics=inspectPCM(samples,rate);
  postMessage({token,type:'pcm',samples,rate,metrics,generationMs:Math.round(performance.now()-t),backend,dtype},[samples.buffer]);
 }catch(e){engine=null;engineKey='';tell(token,'error',{message:String(e?.message||e).slice(0,500)});}
 finally{busy=false}
};
