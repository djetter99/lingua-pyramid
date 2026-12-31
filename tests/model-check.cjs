const assert=require('node:assert/strict'),M=require('../dist/state-machine.js');
const L=require('../dist/lesson-library.js');
const total=3,units=['a','b'];const initial={position:0,phase:'original',queue:[],plan:null,training:null,trainingExamples:[],exampleIndex:0,deferred:[],running:false,completed:false,manualReview:null,mode:'tutor',heardMask:0,awaitingAdvance:false,reflecting:false,covered:[]};
const events=[{type:'TOGGLE'},{type:'PAUSE'},{type:'REPEAT'},{type:'PREVIOUS'},{type:'NEXT'},{type:'AUDIO_ENDED'},{type:'AUDIO_UNCONFIRMED'},{type:'AUTO_ADVANCE'},{type:'START_REVIEW',key:'a'},{type:'START_REVIEW',key:'b'},{type:'EXIT_PRACTICE'},{type:'JUMP',position:0},{type:'JUMP',position:2},{type:'MODE',mode:'story'},{type:'MODE',mode:'tutor'},{type:'DISCARD'},{type:'RESET_ALL'},{type:'RESET_TEXT',preserveShared:false},{type:'RESET_TEXT',preserveShared:true},{type:'RESTORE_PROGRESS',snapshot:{position:2,mode:'tutor',completed:true,memory:{a:'taught'},introduced:['a']}},{type:'RESTORE_PROGRESS',snapshot:{position:1,mode:'story',completed:false,memory:{b:'known'},introduced:[]}},{type:'RESET_UNIT',key:'a'},{type:'RESET_UNIT',key:'b'},{type:'SET_STATUS',key:'a',status:'known'}];
function apply(input,event){
 let {s,known,intro}=input;
 const status=k=>known.includes(k)?'taught':'new';
 const ctx={total,status,planSentence:i=>M.buildPlan(i===0?units:i===1?['b']:[],status,k=>[k+'1',k+'2',k+'3'],line=>line[0]==='b'?['b','a']:['a']),reviewExamples:k=>[k+'1',k+'2',k+'3']};
 if(event.type==='RESET_TEXT'){
  const catalog=[{id:'selected',lines:[0,1,2]},{id:'other',lines:[0,1]}];
  const snapshot=L.resetText(catalog,{lessonId:'selected',position:s.position,mode:s.mode,completed:s.completed,memory:Object.fromEntries(known.map(k=>[k,'taught'])),introduced:intro},l=>l.id==='selected'?['a','b']:['b'],event.preserveShared);
  event={...event,snapshot};
 }
 let out=M.transition(s,event,ctx),count=0;
 if(event.type==='RESET_TEXT'){
  const scope=event.preserveShared?['a']:['a','b'];
  assert.equal(out.audio,'stop');assert.equal(out.state.position,0);assert.equal(out.state.running,false);assert.equal(out.state.phase,'original');assert.equal(out.state.completed,false);assert.equal(out.state.manualReview,null);assert.deepEqual(out.state.queue,[]);assert.equal(out.state.awaitingAdvance,false);
  assert.equal(out.effects.length,1);assert.equal(out.effects[0].type,'RESTORE_MEMORY');
  assert.deepEqual(Object.keys(out.effects[0].snapshot.memory).sort(),known.filter(k=>!scope.includes(k)).sort());
  assert.deepEqual(out.effects[0].snapshot.introduced,intro.filter(k=>!scope.includes(k)));
 }
 if(event.type==='AUDIO_UNCONFIRMED'){assert.equal(out.state.heardMask,s.heardMask);assert.deepEqual(out.effects,[]);assert.equal(out.state.awaitingAdvance,s.running||s.awaitingAdvance);}
 const old=s;
 if(event.type==="AUTO_ADVANCE"&&old.running&&old.awaitingAdvance&&old.phase==="replay"&&!old.reflecting){assert.equal(out.state.position,old.position);assert.equal(out.state.phase,"replay");assert.equal(out.state.reflecting,true);assert.equal(out.audio,"none");assert.deepEqual(out.effects,[]);}
 if(event.type==="AUTO_ADVANCE"&&old.reflecting){assert.equal(out.state.reflecting,false);assert.ok(out.state.position===old.position+1||out.state.completed);}
 if(event.type==='NEXT'&&old.running&&old.awaitingAdvance&&!old.completed&&(old.phase!=="replay"||old.reflecting)){const auto=M.transition(old,{type:'AUTO_ADVANCE'},ctx);assert.deepEqual(out,auto,'Manual and automatic progression mismatch after playback');}
 if(event.type==='NEXT'&&old.phase==='original'&&old.mode==='tutor'&&!old.completed){assert.equal(out.state.phase,'select');assert.equal(out.state.position,old.position);}
 for(;;){s=out.state;M.assert(s,total);
  for(const effect of out.effects){
   if(effect.type==='TAUGHT'){if(old.manualReview)assert.equal(effect.key,old.manualReview.key);assert.equal(old.heardMask,7,'No credit for skipped audio');known=[...new Set([...known,effect.key])].sort()}
   if(effect.type==='INTRODUCED'){if(old.manualReview)assert.equal(effect.key,old.manualReview.key);assert.equal(event.type,'AUDIO_ENDED');assert.equal(old.exampleIndex,0);intro=[...new Set([...intro,effect.key])].sort()}
   if(effect.type==='CLEAR_MEMORY'){known=[];intro=[]}
   if(effect.type==='RESTORE_MEMORY'){known=Object.keys(effect.snapshot.memory).sort();intro=[...effect.snapshot.introduced].sort();assert.equal(s.running,false);assert.equal(s.phase,'original');assert.equal(s.position,effect.snapshot.position);assert.equal(s.completed,effect.snapshot.completed);assert.equal(s.mode,effect.snapshot.mode);}
   if(effect.type==='RESET_UNIT'){known=known.filter(k=>k!==effect.key);intro=intro.filter(k=>k!==effect.key)}
   if(effect.type==='SET_STATUS'){known=[...new Set([...known,effect.key])].sort()}
  }
  if(s.phase!=='select')break;
  assert.ok(++count<4);
  const selection=s,eligible=selection.queue.some(k=>ctx.status(k)==='new'&&(selection.manualReview?ctx.reviewExamples(k):selection.plan.examples[k]).length===3);
  out=M.transition(s,{type:'SELECT'},ctx);
  if(eligible){assert.equal(out.state.phase,'example');assert.equal(out.state.position,selection.position)}
  else if(selection.manualReview){assert.equal(out.state.phase,'original');assert.equal(out.state.position,selection.position);assert.equal(out.state.running,false)}
  else if(selection.covered.length){assert.equal(out.state.phase,'replay');assert.equal(out.state.position,selection.position)}
  else {assert.equal(out.state.phase,'original');assert.equal(out.state.position,Math.min(total-1,selection.position+1));assert.equal(out.state.completed,selection.position===total-1);assert.equal(out.state.covered.length,0)}

 }
 // Origin of replay is restricted to final-example traversal or continued
 // replay; an empty preview can never produce it, even if all units deferred.
 if(s.phase==='replay'){assert.ok(s.covered.length>0);assert.equal(s.mode,'tutor');assert.ok(old.phase==='replay'||old.phase==='example'&&old.exampleIndex===2);assert.equal(s.position,old.position)}
 if(s.phase==='original'){assert.equal(s.covered.length,0);assert.equal(s.plan,null)}
 if(s.phase==='example'&&!s.manualReview){assert.ok(s.plan.queue.includes(s.training));assert.equal(s.trainingExamples,s.plan.examples[s.training]);}
 if(old.plan&&s.plan&&['NEXT','PREVIOUS','REPEAT','PAUSE','TOGGLE','AUDIO_ENDED','AUDIO_UNCONFIRMED','AUTO_ADVANCE'].includes(event.type))assert.equal(s.plan,old.plan,'Plan changed during a guided pass');
 if(old.phase==='example'&&['NEXT','PREVIOUS','REPEAT','PAUSE','AUDIO_ENDED','AUDIO_UNCONFIRMED','AUTO_ADVANCE','EXIT_PRACTICE','DISCARD'].includes(event.type))assert.equal(s.position,old.position,'Example navigation cannot change story position');
 if(old.phase==='example'&&event.type==='NEXT'&&old.exampleIndex<2){assert.equal(s.phase,'example');assert.equal(s.exampleIndex,old.exampleIndex+1);assert.equal(s.training,old.training)}
 if(old.phase==='example'&&event.type==='PREVIOUS')assert.equal(s.exampleIndex,Math.max(0,old.exampleIndex-1));
 if(old.phase==='example'&&event.type==='REPEAT'){assert.equal(s.exampleIndex,old.exampleIndex);assert.equal(s.training,old.training)}
 if(event.type==='START_REVIEW'&&status(event.key)==='new'){
  assert.equal(s.position,old.position);assert.equal(s.phase,'example');assert.equal(s.training,event.key);assert.equal(s.manualReview.key,event.key);assert.equal(s.exampleIndex,0);assert.deepEqual(s.queue,[]);
 }
 if(s.manualReview&&s.phase==='example'){assert.equal(s.training,s.manualReview.key);assert.deepEqual(s.queue,[])}
 if(old.manualReview&&['NEXT','PREVIOUS','REPEAT','PAUSE','TOGGLE','AUDIO_ENDED','AUDIO_UNCONFIRMED','AUTO_ADVANCE','EXIT_PRACTICE','DISCARD'].includes(event.type)){
  assert.equal(s.position,old.position);if(s.manualReview)assert.equal(s.training,old.manualReview.key);
  else{assert.equal(s.phase,'original');assert.equal(s.running,false);assert.equal(s.completed,old.manualReview.wasCompleted);}
 }
 if(event.type==='AUTO_ADVANCE'&&!old.awaitingAdvance)assert.deepEqual(s,old)
 for(const k of units)assert.notEqual(M.rowActions(status(k)).reset,M.rowActions(status(k)).practice);
 const progress=M.pyramidProgress(s),prior=M.pyramidProgress(old);
 if(s.phase==="example"){
  assert.equal(progress.example,s.exampleIndex+1);assert.equal(progress.examples,3);
  assert.ok(progress.unit>=1&&progress.unit<=progress.total);
  assert.equal(progress.review,!!s.manualReview);
 }else assert.equal(progress,null);
 if(prior&&progress&&["NEXT","PREVIOUS","REPEAT","PAUSE","TOGGLE","AUDIO_ENDED","AUDIO_UNCONFIRMED","AUTO_ADVANCE"].includes(event.type)){
  assert.equal(progress.total,prior.total,"Pyramid denominator changed mid-pass");
  if(old.training===s.training)assert.equal(progress.unit,prior.unit,"Example navigation changed unit number");
  else assert.ok(progress.unit>prior.unit,"Next learning unit must increase ordinal");
 }
 if(!s.running)assert.equal(s.awaitingAdvance,false);
 return {s,known,intro};
}
const key=x=>JSON.stringify(x);const todo=[{s:initial,known:[],intro:[]}],seen=new Set([key(todo[0])]);let edges=0;
for(let i=0;i<todo.length;i++){const from=todo[i];for(const e of events){const dest=apply(from,e);edges++;const k=key(dest);if(!seen.has(k)){seen.add(k);todo.push(dest)}}}
console.log('Exhaustive finite abstraction:',seen.size,'reachable states;',edges,'transitions verified.');

// Exhaust every directed graph on three units (including self-loops and
// cycles), all root sets and all initial familiarity masks. The independent
// fixed-point oracle does not use the implementation's DFS or validator.
let closureCases=0;
const graphUnits=['x','y','z'];
for(let edgeMask=0;edgeMask<512;edgeMask++)for(let rootMask=0;rootMask<8;rootMask++)for(let knownMask=0;knownMask<8;knownMask++){
 const roots=graphUnits.filter((_,i)=>rootMask&(1<<i)),status=k=>knownMask&(1<<graphUnits.indexOf(k))?'known':'new';
 const edges=k=>graphUnits.filter((_,j)=>edgeMask&(1<<(3*graphUnits.indexOf(k)+j)));
 const choose=k=>[edges(k),[k],[k]],plan=M.buildPlan(roots,status,choose,line=>line);
 const expected=new Set(roots.filter(k=>status(k)==='new'));
 for(let i=0;i<graphUnits.length;i++)for(const k of [...expected])for(const d of edges(k))if(status(d)==='new')expected.add(d);
 assert.deepEqual([...plan.queue].sort(),[...expected].sort());
 assert.equal(plan.queue.length,new Set(plan.queue).size);
 for(const k of plan.queue)assert.deepEqual(plan.examples[k],choose(k));
 closureCases++;
}
// A fourth candidate contains a tempting unwanted dependency. The actual
// selected three include a legitimate non-root dependency and a cycle.
const chosen={r:[['r','d'],['r'],['r'],['r','unused']],d:[['d','r'],['d'],['d']],unused:[['unused'],['unused'],['unused']]};
const sample=M.buildPlan(['r'],()=> 'new',k=>chosen[k].slice(0,3),x=>x);
assert.deepEqual(sample.queue,['d','r']);assert.ok(!sample.queue.includes('unused'));
assert.throws(()=>M.verifyPlan({...sample,queue:[...sample.queue,'unused'],examples:{...sample.examples,unused:chosen.unused}},['r'],()=> 'new',x=>x),/Unreachable/);
assert.throws(()=>M.verifyPlan({...sample,queue:['r'],examples:{r:sample.examples.r}},['r'],()=> 'new',x=>x),/Missing selected practice/);
console.log('Selected-example closure:',closureCases,'graph/root/knowledge cases; unused candidate excluded, example-only dependency and cycles retained; malformed certificates rejected.');

// Selector partition proof obligations: every queue element has one of
// three mutually exclusive classifications. Verify the concrete reducer
// over each ordered sequence (up to 4 representatives), both values of
// the only replay-relevant coverage predicate, review/running/terminal
// flags. The accompanying induction extends the queue-length argument.
const words=[[]];
for(let length=1;length<=4;length++){for(const prev of words.filter(q=>q.length===length-1))for(const kind of ['known','unsafe','eligible'])words.push([...prev,kind])}
let selectorCases=0;const outcomes=new Set();
for(const sequence of words)for(const coveredFlag of [false,true])for(const manual of [false])for(const running of [false,true])for(const position of [0,total-1]){
 const queue=sequence.map((kind,i)=>kind+':'+i),ctx={total,status:k=>k.startsWith('known')?'known':'new',examples:k=>k.startsWith('eligible')?[1,2,3]:[]};
 const state={...initial,phase:'select',queue,plan:{queue:[...queue,...(coveredFlag?['prior-traversed-unit']:[])],examples:Object.fromEntries(queue.map(k=>[k,ctx.examples(k)]))},covered:coveredFlag?['prior-traversed-unit']:[],running,position,manualReview:manual?{key:'review',wasCompleted:false}:null};
 const result=M.transition(state,{type:'SELECT'},ctx),next=result.state,first=queue.find(k=>k.startsWith('eligible'));
 if(first){assert.equal(next.phase,'example');assert.equal(next.training,first);assert.equal(next.position,position);outcomes.add('practice')}
 else if(manual){assert.equal(next.phase,'original');assert.equal(next.position,position);assert.equal(next.running,false);outcomes.add('review-return')}
 else if(coveredFlag){assert.equal(next.phase,'replay');assert.equal(next.position,position);outcomes.add('replay')}
 else {assert.equal(next.phase,'original');assert.equal(next.position,Math.min(position+1,total-1));assert.equal(next.completed,position===total-1);assert.deepEqual(next.covered,[]);outcomes.add(queue.length?'skip-ineligible':'skip-empty')}
 if(next.phase==='replay')assert.equal(result.audio,running?'play':'stop');
 if(!first&&!manual&&!coveredFlag)assert.equal(result.audio,running&&position<total-1?'play':'stop');
 selectorCases++;
}
assert.equal(outcomes.size,4,'Guided selector proof partitions not covered');
console.log('Conditional-replay selector:',selectorCases,'partition cases, all four guided outcomes; no replay without traversal.');


// Focused selection identity, including absent data, stale status, and
// final return: a second unit cannot enter the queue or receive credit.
let reviewCases=0;
for(const target of units)for(const available of [false,true])for(const known of [false,true])for(const hasQueue of [false,true])for(const completed of [false,true])for(const position of [0,total-1]){
 const state={...initial,position,phase:'select',running:true,manualReview:{key:target,wasCompleted:completed},queue:hasQueue?[target]:[]};
 const ctx={total,status:k=>known?'taught':'new',reviewExamples:k=>available?[k+'1',k+'2',k+'3']:[],examples:()=>{throw Error('Guided examples invoked for direct review')}};
 const out=M.transition(state,{type:'SELECT'},ctx);
 if(hasQueue&&!known&&available){assert.equal(out.state.training,target);assert.equal(out.state.exampleIndex,0);assert.deepEqual(out.state.queue,[])}
 else{assert.equal(out.state.phase,'original');assert.equal(out.state.position,position);assert.equal(out.state.completed,completed);assert.equal(out.state.running,false)}
 assert.throws(()=>M.assert({...state,queue:[target,target==='a'?'b':'a']},total),/another unit/);
 reviewCases++;
}
console.log('Focused review selector:',reviewCases,'partition cases; exact target or explicit return, never a prerequisite.');

// Reset stack is pure, bounded, and reversible even when the reset branch
// received new learning before undo.
const snapshotA={position:1,memory:{a:'known'}},snapshotB={position:0,memory:{b:'taught'}};
const empty={undo:[],redo:[]};
const checkpoint=M.checkpoint(empty,snapshotA);
assert.deepEqual(empty,{undo:[],redo:[]});
const undo=M.travel(checkpoint,snapshotB,'undo');assert.deepEqual(undo.snapshot,snapshotA);
const redo=M.travel(undo.history,snapshotA,'redo');assert.deepEqual(redo.snapshot,snapshotB);
assert.deepEqual(M.checkpoint(undo.history,snapshotA).redo,[]);
let long=empty;for(let i=0;i<25;i++)long=M.checkpoint(long,{position:i});
assert.equal(long.undo.length,M.historyLimit);assert.equal(M.travel(empty,snapshotA,'undo'),null);
console.log("Bounded pure reset history and two-way snapshot recovery verified.");

// Model the durable-to-transient boundary exhaustively over equivalence
// classes of persisted values. Each boot has an idle, visible story cursor;
// history is a bounded set of valid, restorable durable snapshots.
const atoms=[undefined,null,false,true,0,1,2,-1,3,1.5,"2",{},[]];
let boots=0;
for(const position of atoms)for(const mode of [undefined,"story","tutor","invalid"])
for(const completed of [undefined,false,true,"true"])
for(const memory of [undefined,null,[],{a:"known",b:"taught",c:"new"},{a:"wrong",b:"new"}])
for(const introduced of [undefined,[],["a","a","c",null]])
for(const progressHistory of [undefined,{undo:[null,{position:2,mode:"story",completed:true,memory:{a:"known"},introduced:["a"]}],redo:Array(15).fill({position:1,mode:"tutor",completed:false,memory:{b:"taught"},introduced:[]})}]){
 const h=M.hydrate({position,mode,completed,memory,introduced,progressHistory,phase:"example",running:true,reflecting:true},total,k=>units.includes(k));
 M.assert(h.state,total);assert.equal(h.state.phase,"original");assert.equal(h.state.running,false);assert.equal(h.state.reflecting,false);assert.equal(h.state.awaitingAdvance,false);
 assert.equal(h.state.position,Number.isInteger(position)?Math.min(total-1,Math.max(0,position)):0);
 assert.equal(h.state.completed,completed===true&&h.state.position===total-1);
 assert.ok(Object.keys(h.progress.memory).every(k=>units.includes(k)));
 if(memory?.a==="known")assert.equal(h.progress.memory.a,"known");
 for(const direction of ["undo","redo"]){assert.ok(h.history[direction].length<=M.historyLimit);for(const snapshot of h.history[direction]){
  const restored=M.transition(h.state,{type:"RESTORE_PROGRESS",snapshot},{total});
  assert.equal(restored.state.position,snapshot.position);assert.equal(restored.state.running,false);assert.equal(restored.state.phase,"original");
 }}
 const reset=M.transition(h.state,{type:"RESET_ALL"},{total});assert.equal(reset.state.position,0);assert.equal(reset.state.completed,false);assert.deepEqual(reset.effects,[{type:"CLEAR_MEMORY"}]);boots++;
}
for(const v of atoms)M.assert(M.hydrate(v,total,k=>units.includes(k)).state,total);
console.log("Hydration model:",boots,"persisted-state equivalence cases; reset and restore valid from every startup.");

// Compose a finite speech-generation model with the lesson-credit edge.
// Timeouts, stale, duplicate and out-of-order signals cannot manufacture
// confirmed completion. Model the only way the adapter emits AUDIO_ENDED.
const speechEvents=['REQUEST','START','END','UNCONFIRMED_END','FAIL','TIMEOUT','CANCEL'];
const initialSpeech={phase:'idle',token:0};
const speechTodo=[initialSpeech],speechSeen=new Set([JSON.stringify(initialSpeech)]);
let speechEdges=0;
for(let i=0;i<speechTodo.length;i++){
 const old=speechTodo[i];
 for(const type of speechEvents)for(let token=0;token<=3;token++)for(const keepFailure of [false,true]){
  const next=M.speechTransition(old,{type,token,keepFailure});speechEdges++;
  assert.ok(['idle','requesting','speaking','finished','unconfirmed','failed'].includes(next.phase));
  const credit=type==='END'&&next!==old&&next.phase==='finished';
  if(credit){assert.equal(old.phase,'speaking');assert.equal(token,old.token)}
  if(type==='UNCONFIRMED_END'&&old.phase==='requesting'&&token===old.token){assert.equal(next.phase,'unconfirmed');assert.equal(credit,false)}
  if(type==='END'&&old.phase==='requesting'&&token===old.token)assert.equal(next.phase,'failed');
  if(type!=='CANCEL'&&token!==old.token)assert.equal(next,old);
  if(type==='CANCEL'&&token>old.token)assert.ok(next.phase==='idle'||(keepFailure&&old.phase==='failed'&&next.phase==='failed'));
  if(next.phase==='speaking'&&old.phase!=='speaking'){assert.equal(type,'START');assert.equal(old.phase,'requesting');assert.equal(token,old.token)}
  if(['FAIL','TIMEOUT'].includes(type)&&token===old.token&&['requesting','speaking'].includes(old.phase))assert.equal(next.phase,'failed');
  if(old.phase==='failed'&&type!=='CANCEL')assert.equal(next,old);
  const k=JSON.stringify(next);if(!speechSeen.has(k)){speechSeen.add(k);speechTodo.push(next)}
 }
}
console.log('Speech lifecycle:',speechSeen.size,'reachable states;',speechEdges,'transitions; start evidence, stale callbacks, failure and credit guards verified.');

// Bounded composition of lesson speech and the independent wake tone.
// Adapter interlock: a new request cancels the other output first;
// asynchronous callbacks carry only the originating output's token.
const live=a=>['requesting','speaking'].includes(a.phase);
const productInitial={speech:initialSpeech,wake:initialSpeech};
const productQueue=[productInitial],productSeen=new Set([key(productInitial)]);
let productEdges=0;
const productEvents=['PLAY','WAKE','STOP'];
for(const owner of ['speech','wake'])for(const type of ['START','END','UNCONFIRMED_END','FAIL','TIMEOUT'])for(let token=0;token<=2;token++)productEvents.push({owner,type,token});
const cancel=a=>M.speechTransition(a,{type:'CANCEL',token:a.token+1});
const request=a=>M.speechTransition(cancel(a),{type:'REQUEST',token:a.token+1});
for(let i=0;i<productQueue.length;i++)for(const event of productEvents){
 const old=productQueue[i];let next,credit=false;
 if(typeof event==='string'){
  if(old.speech.token>=2||old.wake.token>=2)continue;
  next=event==='PLAY'?{speech:request(old.speech),wake:cancel(old.wake)}:
   event==='WAKE'?{speech:cancel(old.speech),wake:request(old.wake)}:
    {speech:cancel(old.speech),wake:cancel(old.wake)};
 }else{
  next={...old,[event.owner]:M.speechTransition(old[event.owner],event)};
  credit=event.owner==='speech'&&event.type==='END'&&next.speech!==old.speech&&next.speech.phase==='finished';
  if(event.owner==='wake'){assert.equal(next.speech,old.speech);assert.equal(credit,false);}
  if(credit){assert.equal(old.speech.phase,'speaking');assert.equal(event.token,old.speech.token);}
 }
 assert.ok(!(live(next.speech)&&live(next.wake)),'Output owners must not overlap');
 productEdges++;
 const k=key(next);if(!productSeen.has(k)){productSeen.add(k);productQueue.push(next);}
}
console.log('Speech/wake ownership model:',productSeen.size,'reachable states;',productEdges,'transitions; output exclusion and independent credit verified.');


// Bounded exhaustive observer over all browser flag equivalence classes.
const observedInitial={activeRun:0,idleRun:0,observed:false,complete:false};
const observedTodo=[observedInitial],observedSeen=new Set([key(observedInitial)]);let observedEdges=0;
const flags=[true,false,undefined];
const samples=[];
for(const speaking of flags)for(const pending of flags)for(const paused of flags)for(const plausible of [false,true])samples.push({kind:'poll',speaking,pending,paused,plausible});
samples.push({kind:'end',plausible:false},{kind:'end',plausible:true});
for(let i=0;i<observedTodo.length;i++)for(const sample of samples){
 const s=observedTodo[i],n=M.speechObservation(s,sample);observedEdges++;
 if(n.observed&&!s.observed){assert.equal(sample.kind,'poll');assert.equal(sample.speaking,true);assert.equal(s.activeRun,1)}
 if(n.complete){assert.equal(sample.plausible,true);if(sample.kind==='poll'){assert.equal(sample.speaking,false);assert.notEqual(sample.pending,true);assert.notEqual(sample.paused,true);assert.equal(n.observed,true);assert.equal(n.idleRun,2)}}
 if(n.complete){const action=M.speechTransition({phase:'requesting',token:1},{type:'UNCONFIRMED_END',token:1});assert.equal(action.phase,'unconfirmed');assert.notEqual(action.phase,'finished')}
 const k=key(n);if(!observedSeen.has(k)){observedSeen.add(k);observedTodo.push(n)}
}
console.log('Passive speech observer:',observedSeen.size,'reachable states;',observedEdges,'transitions; weak recovery never becomes confirmed credit.');
