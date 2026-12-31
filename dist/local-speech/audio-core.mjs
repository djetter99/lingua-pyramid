// Small, pure lifecycle used by the actual browser controller.
export const initial=()=>({phase:'idle',token:0,hasAudio:false});
export function transition(s,e){
 if(e.type==='GENERATE')return {phase:'loading',token:s.token+1,hasAudio:false};
 if(e.type==='STOP')return {phase:'idle',token:s.token+1,hasAudio:false};
 if(e.token!==s.token)return s;
 if(e.type==='LOADED'&&s.phase==='loading')return {...s,phase:'generating'};
 if(e.type==='PCM'&&s.phase==='generating')return {...s,phase:'ready',hasAudio:true};
 if(e.type==='PLAY'&&s.hasAudio&&['ready','completed'].includes(s.phase))return {...s,phase:'starting'};
 if(e.type==='PLAYING'&&s.phase==='starting')return {...s,phase:'playing'};
 if(e.type==='ENDED'&&s.phase==='playing')return {...s,phase:'completed'};
 if(e.type==='BLOCKED'&&s.phase==='starting')return {...s,phase:'ready'};
 if(e.type==='PAUSE'&&['starting','playing'].includes(s.phase))return {...s,phase:'ready'};
 if(e.type==='FAIL'&&['loading','generating','starting','playing','ready'].includes(s.phase))return {...s,phase:'error',hasAudio:false};
 return s;
}
export function inspectPCM(samples,rate){
 if(!(samples instanceof Float32Array)||!Number.isInteger(rate)||rate<8000||rate>48000||samples.length<rate*.15||samples.length>rate*60)throw Error('Invalid audio dimensions');
 let peak=0,sum=0,clipped=0;
 for(const x of samples){if(!Number.isFinite(x))throw Error('Non-finite speech sample');const a=Math.abs(x);peak=Math.max(peak,a);sum+=x*x;if(a>=1)clipped++}
 const rms=Math.sqrt(sum/samples.length);
 if(rms<.001||peak<.01)throw Error('Synthesizer returned silent audio');
 if(peak>4||clipped/samples.length>.05)throw Error('Invalid or excessively clipped audio');
 return {duration:samples.length/rate,samples:samples.length,rate,rms,peak,clipped};
}
export function encodeWav(samples,rate){
 inspectPCM(samples,rate);
 const bytes=new Uint8Array(44+samples.length*2),v=new DataView(bytes.buffer);
 const text=(p,s)=>{for(let i=0;i<s.length;i++)bytes[p+i]=s.charCodeAt(i)};
 text(0,'RIFF');v.setUint32(4,bytes.length-8,true);text(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,samples.length*2,true);
 for(let i=0;i<samples.length;i++){const x=Math.max(-1,Math.min(1,samples[i]));v.setInt16(44+i*2,Math.round(x*(x<0?32768:32767)),true)}
 return bytes;
}
