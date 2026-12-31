// Replay *independently generated* Quint ITF traces against actual application
// transition functions. The bridge projects concrete fields into model fields;
// no production logic is sourced from the specification or copied here.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const M=require('../dist/state-machine.js');
const folder=process.argv[2];assert.ok(folder,'Trace directory required');
const decode=x=>Array.isArray(x)?x.map(decode):x&&typeof x==='object'?('#bigint'in x?Number(x['#bigint']):'#set'in x?x['#set'].map(decode).sort((a,b)=>a-b):Object.fromEntries(Object.entries(x).map(([k,v])=>[k,decode(v)]))):x;
const sorted=s=>[...s].sort((a,b)=>a-b);
let traces=0,steps=0;
for(const file of fs.readdirSync(folder).filter(f=>/^nav-.*\.json$/.test(f))){
 const rows=JSON.parse(fs.readFileSync(path.join(folder,file),'utf8')).states.map(decode);
 let s=M.hydrate({},2,()=>true).state,taught=new Set(),introduced=new Set();
 const examples=k=>[{focus:k},{focus:k},{focus:k}],status=k=>taught.has(k)?'taught':'new';
 const ctx={total:2,status,reviewExamples:examples,planSentence:()=>M.buildPlan([1,2],status,examples,l=>[l.focus])};
 function project(){return {armed:s.awaitingAdvance,completed:s.completed,covered:!!s.covered.length,example:s.exampleIndex,guided:s.mode==='tutor',
  heard:[0,1,2].filter(i=>s.heardMask&(1<<i)),introduced:sorted(introduced),phase:s.phase,pos:s.position,queue:s.queue,
  reflecting:s.reflecting,review:s.manualReview?.key||0,running:s.running,taught:sorted(taught),unit:s.training||0,wasComplete:s.manualReview?.wasCompleted||false}}
 assert.deepEqual(project(),rows[0].n,file+' initial');
 for(let i=1;i<rows.length;i++){
  const {event,n}=rows[i],types={play:'TOGGLE',pause:'PAUSE',next:'NEXT',back:'PREVIOUS',heard:'AUDIO_ENDED',weak:'AUDIO_UNCONFIRMED',timer:'AUTO_ADVANCE',review1:'START_REVIEW',review2:'START_REVIEW',exit:'EXIT_PRACTICE',mode:'MODE'};
  let e={type:types[event],...(event.startsWith('review')?{key:Number(event.at(-1))}:{}),...(event==='mode'?{mode:s.mode==='tutor'?'story':'tutor'}:{})};
  assert.ok(e.type, 'unexpected model event '+event);
  do{
   const r=M.transition(s,e,ctx);s=r.state;
   for(const effect of r.effects){if(effect.type==='TAUGHT')taught.add(effect.key);if(effect.type==='INTRODUCED')introduced.add(effect.key)}
   e={type:'SELECT'};
  }while(s.phase==='select');
  assert.deepEqual(project(),n,file+' step '+i+' '+event);steps++;
 }
 traces++;
}
assert.ok(traces>0&&steps>0,'No navigation traces replayed');
console.log('Quint navigation conformance: '+traces+' independently generated traces, '+steps+' actual transition edges matched.');
