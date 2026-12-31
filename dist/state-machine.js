/* Pure transition system. No DOM, timers, speech API, or persistence.
 * All data-dependent inputs are supplied by a read-only context.
 * Internal SELECT transitions are drained synchronously by the adapter. */
const TutorMachine=(()=>{
 const actions=(state,total)=>{
  const example=state.phase==="example";
  return {back:example?state.exampleIndex>0:state.phase==="replay"||state.position>0,
    next:example||!state.completed,
    repeat:true,exitPractice:example,
    backLabel:example?"Previous example":state.phase==="replay"?"Original sentence":"Previous sentence",
    nextLabel:example?(state.exampleIndex<2?"Next example":"Finish examples"):(state.phase==="original"&&state.mode==="tutor"?"Next learning step":"Next sentence"),
    repeatLabel:example?"Repeat example":"Repeat sentence"};
 };
 // Bounded reset history: entries are independent durable progress snapshots.
 const historyLimit=10;
 const checkpoint=(history,current)=>({undo:[...history.undo,current].slice(-historyLimit),redo:[]});
 const travel=(history,current,direction)=>{
  if(direction!=="undo"&&direction!=="redo")throw Error("Invalid reset history direction");
  const other=direction==="undo"?"redo":"undo",stack=history[direction];
  if(!stack.length)return null;
  return {snapshot:stack.at(-1),history:{...history,[direction]:stack.slice(0,-1),[other]:[...history[other],current].slice(-historyLimit)}};
 };
 const rowActions=status=>({reset:status!=="new",practice:status==="new"});
 // Speech lifecycle is separate from lesson navigation. Only browser
 // evidence can move a request to speaking; only a started attempt can end.
 // Tokens bind every callback to the current utterance generation.
 function speechTransition(state,event){
  const {type,token}=event;
  if(type==="CANCEL"&&token>=state.token)return {token,phase:event.keepFailure&&state.phase==="failed"?"failed":"idle"};
  if(type==="REQUEST"&&token===state.token&&state.phase==="idle")return {token,phase:"requesting"};
  if(token!==state.token)return state;
  if(type==="START"&&state.phase==="requesting")return {token,phase:"speaking"};
  if(type==="UNCONFIRMED_END"&&state.phase==="requesting")return {token,phase:"unconfirmed"};
  if(type==="END"&&(state.phase==="requesting"||state.phase==="speaking"))return {token,phase:state.phase==="speaking"?"finished":"failed"};
  if((type==="FAIL"||type==="TIMEOUT")&&(state.phase==="requesting"||state.phase==="speaking"))return {token,phase:"failed"};
  return state;
 }

 // Passive speech observation is weaker than per-utterance events.
 // It can support unconfirmed progress, never confirmed learning credit.
 function speechObservation(state,event){
  if(event.kind==="end")return {...state,complete:event.plausible===true};
  if(event.kind!=="poll")return state;
  if(event.paused===true||typeof event.speaking!=="boolean")return {...state,activeRun:0,idleRun:0,complete:false};
  if(event.speaking){
   const activeRun=Math.min(2,state.activeRun+1);
   return {...state,activeRun,idleRun:0,observed:state.observed||activeRun===2,complete:false};
  }
  const idleRun=state.observed&&event.pending!==true?Math.min(2,state.idleRun+1):0;
  return {...state,activeRun:0,idleRun,complete:idleRun===2&&event.plausible===true};
 }

 // Read-only progress within the planned pyramid. Deferred units count as
 // considered, not learned; union avoids double-counting unheard examples.
 function pyramidProgress(s){
  if(s.phase!=="example")return null;
  const considered=new Set([...s.covered,...s.deferred]);
  return {unit:considered.size+1,total:considered.size+1+s.queue.length,example:s.exampleIndex+1,examples:3,review:!!s.manualReview};
 }
 // Compile one immutable-by-convention plan per guided pass. Only selected
 // example lines create dependency edges, never the unused candidate pool.
 function buildPlan(roots,status,choose,keysOf,rank=()=>0){
  const required=[...new Set(roots)].filter(k=>status(k)==="new").sort((a,b)=>rank(a)-rank(b));
  const discovered=new Set(required),visiting=new Set(),visited=new Set(),queue=[],examples=Object.create(null);
  function visit(key){
   if(visited.has(key)||visiting.has(key))return;
   visiting.add(key);
   const lines=choose(key,[...discovered]);
   examples[key]=lines.length===3?lines.slice():[];
   const deps=[...new Set(examples[key].flatMap(keysOf))].filter(k=>k!==key&&status(k)==="new").sort((a,b)=>rank(a)-rank(b));
   for(const dep of deps)discovered.add(dep);
   for(const dep of deps)visit(dep);
   visiting.delete(key);visited.add(key);queue.push(key);
  }
  for(const key of required)visit(key);
  const plan={roots:required,queue,examples};
  verifyPlan(plan,roots,status,keysOf);
  return plan;
 }
 // Independent reachability check: closure is computed from selected lines
 // rather than trusting DFS's discovery set or order.
 function verifyPlan(plan,roots,status,keysOf){
  const required=[...new Set(roots)].filter(k=>status(k)==="new"),reached=new Set(required),todo=[...required];
  if(new Set(plan.queue).size!==plan.queue.length||Object.keys(plan.examples).length!==plan.queue.length)throw Error("Duplicate or missing plan entry");
  for(let i=0;i<todo.length;i++){
   const key=todo[i],lines=plan.examples[key];
   if(!Array.isArray(lines)||![0,3].includes(lines.length))throw Error("Missing selected practice for "+key);
   for(const dep of lines.flatMap(keysOf))if(status(dep)==="new"&&!reached.has(dep)){reached.add(dep);todo.push(dep)}
  }
  if(plan.queue.length!==reached.size||plan.queue.some(k=>!reached.has(k)||!Object.prototype.hasOwnProperty.call(plan.examples,k)))throw Error("Unreachable or omitted learning unit");
  if(new Set(plan.roots).size!==required.length||plan.roots.length!==required.length||plan.roots.some(k=>!required.includes(k)))throw Error("Wrong plan roots");
 }
 const base=(s,extra={})=>({...s,phase:"original",queue:[],plan:null,training:null,trainingExamples:[],exampleIndex:0,heardMask:0,awaitingAdvance:false,reflecting:false,deferred:[],covered:[],manualReview:null,...extra});
 const move=(s,position)=>base(s,{position,completed:false,running:s.running});
 // Durable inputs are untrusted: old versions and storage access must not
 // create a transient, playing, or invalid state at startup.
 const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v:{};
 const statuses=["new","known","taught","assumed"];
 const cleanMemory=(v,exists)=>Object.fromEntries(Object.entries(record(v)).filter(([k,x])=>exists(k)&&statuses.includes(x)));
 const cleanIntroduced=(v,exists)=>[...new Set((Array.isArray(v)?v:[]).filter(k=>typeof k==="string"&&exists(k)))];
 function hydrate(value,total,exists){
  const v=record(value),pos=Number.isInteger(v.position)?Math.max(0,Math.min(total-1,v.position)):0;
  const progress={position:pos,mode:v.mode==="story"?"story":"tutor",completed:v.completed===true&&pos===total-1,memory:cleanMemory(v.memory,exists),introduced:cleanIntroduced(v.introduced,exists)};
  const validate=x=>{const a=record(x);if(!Number.isInteger(a.position)||a.position<0||a.position>=total||!["tutor","story"].includes(a.mode)||typeof a.completed!=="boolean"||!a.memory||typeof a.memory!=="object"||Array.isArray(a.memory)||!Array.isArray(a.introduced))return null;
   return {position:a.position,mode:a.mode,completed:a.completed&&a.position===total-1,memory:cleanMemory(a.memory,exists),introduced:cleanIntroduced(a.introduced,exists)}};
  const history=record(v.progressHistory),stack=x=>(Array.isArray(x)?x:[]).slice(-historyLimit).map(validate).filter(Boolean);
  const choices=record(v.voices),voices=Object.fromEntries(["alternateVoice","narratorVoice"].filter(k=>typeof choices[k]==="string").map(k=>[k,choices[k]]));
  const preferences={rate:typeof v.rate==="number"&&Number.isFinite(v.rate)?Math.max(.5,Math.min(1.3,v.rate)):.85,cardSpeed:Number.isFinite(v.cardSpeed)?Math.max(0,Math.min(100,v.cardSpeed)):50,highlightEnabled:v.highlightEnabled!==false,voices};
  const state=base({position:pos,mode:progress.mode,completed:progress.completed,running:false});
  assert(state,total);
  return {state,progress,preferences,history:{undo:stack(history.undo),redo:stack(history.redo)}};
 }

 function assert(s,total){
  if(!Number.isInteger(s.position)||s.position<0||s.position>=total)throw Error("Invalid story cursor");
  if(!["original","example","replay","select"].includes(s.phase))throw Error("Invalid phase");
  if(s.completed&&(s.running||s.phase!=="original"||s.manualReview))throw Error("Completed state is not idle");
  if(!Number.isInteger(s.heardMask)||s.heardMask<0||s.heardMask>7)throw Error("Invalid heard mask");
  if(s.phase==="example"&&(!s.training||s.trainingExamples.length!==3||s.exampleIndex<0||s.exampleIndex>2))throw Error("Invalid example state");
  if(s.phase!=="example"&&(s.training!==null||s.exampleIndex!==0||s.trainingExamples.length||s.heardMask!==0))throw Error("Practice data outside example state");
  if(s.manualReview){
   if(s.phase!=="example"&&s.phase!=="select")throw Error("Manual review escaped its scope");
   if(s.phase==="example"&&(s.training!==s.manualReview.key||s.queue.length))throw Error("Direct review changed selected unit");
   if(s.phase==="select"&&(s.queue.length>1||s.queue.some(k=>k!==s.manualReview.key)))throw Error("Direct review queued another unit");
  }
  if(s.phase==="original"||s.manualReview){if(s.plan!=null)throw Error("Plan escaped guided pass")}
  else{
   if(!s.plan)throw Error("Missing guided plan");
   if([...s.queue,...s.covered,...s.deferred].some(k=>!s.plan.queue.includes(k)))throw Error("Learning unit outside plan");
   if(s.phase==="example"&&(!s.plan.queue.includes(s.training)||s.trainingExamples!==s.plan.examples[s.training]))throw Error("Practice changed frozen examples");
  }
  if(!Array.isArray(s.covered)||new Set(s.covered).size!==s.covered.length)throw Error("Invalid pass-local coverage");
  if(s.phase==="original"&&s.covered.length!==0)throw Error("Original carries stale practice coverage");
  if(s.phase==="replay"&&(s.mode!=="tutor"||s.covered.length===0))throw Error("Replay requires actual guided pyramid practice");
  if(s.awaitingAdvance&&!s.running)throw Error("Paused state has an armed auto transition");
  if(typeof s.reflecting!=="boolean"||s.reflecting&&(!s.running||!s.awaitingAdvance||s.phase!=="replay"||s.mode!=="tutor"))throw Error("Invalid reflection state");
 }
 function transition(old,event,ctx){
  assert(old,ctx.total);let s={...old},effects=[],audio="none",notice=null,render=true;
  const type=event.type;
  const resetAwait=()=>{s.awaitingAdvance=false;s.reflecting=false};
  const reposition=i=>{s=move(s,Math.max(0,Math.min(ctx.total-1,i)));audio=s.running?"play":"stop"};
  const select=()=>{s={...s,phase:"select",training:null,trainingExamples:[],exampleIndex:0,heardMask:0,awaitingAdvance:false,reflecting:false};audio="none"};
  const finishStory=()=>{s=base(s,{running:false,completed:true});audio="stop";notice="story-complete"};
  const nextStory=()=>{if(s.position===ctx.total-1)finishStory();else reposition(s.position+1)};
  const leaveExample=()=>{s.covered=[...new Set([...s.covered,s.training])];if(s.heardMask===7)effects.push({type:"TAUGHT",key:s.training});else s.deferred=[...s.deferred,s.training];select()};
  const stepExample=()=>{resetAwait();if(s.exampleIndex<2){s.exampleIndex++;audio=s.running?"play":"stop"}else leaveExample()};
  // Shared pedagogical edge. Manual navigation grants no speech credit.
  const advance=()=>{resetAwait();if(s.phase==="example"){stepExample();return}
    if(s.phase==="original"&&s.mode==="tutor"){s.plan=ctx.planSentence(s.position);s.queue=[...s.plan.queue];s.deferred=[];s.covered=[];select();return}
    nextStory();
  };
  switch(type){
   case "TOGGLE": if(s.running){s.running=false;resetAwait();audio="stop"}else{if(s.completed)s=base(s,{position:0,completed:false});s.running=true;resetAwait();audio="play"}break;
   case "PAUSE": s.running=false;resetAwait();audio="stop";break;
   case "REPEAT": s.completed=false;s.running=true;resetAwait();audio="play";break;
   case "PREVIOUS":
    if(!actions(s,ctx.total).back)break;
    if(s.phase==="example"){s.exampleIndex--;resetAwait();audio=s.running?"play":"stop"}
    else if(s.phase==="replay")reposition(s.position);
    else reposition(s.position-1);
    break;
   case "NEXT":
    if(!actions(s,ctx.total).next)break;
    advance();
    break;
   case "AUDIO_UNCONFIRMED":
   case "AUDIO_ENDED":
    render=false;
    if(!s.running||s.awaitingAdvance)break;
    s.awaitingAdvance=true;
    if(type==="AUDIO_ENDED"&&s.phase==="example"){s.heardMask|=1<<s.exampleIndex;if(s.exampleIndex===0)effects.push({type:"INTRODUCED",key:s.training})}
    break;
   case "AUTO_ADVANCE":
    if(!s.running||!s.awaitingAdvance){render=false;break}
    // Replay has two timer edges: ordinary reading, then silent reflection.
    if(s.phase==="replay"&&!s.reflecting){s.reflecting=true;render=false;break}
    advance();break;
   case "SELECT":
    if(s.phase!=="select")throw Error("Unexpected internal SELECT");
    {
     let pending=[...s.queue],deferred=[...s.deferred],found=false;
     while(pending.length){const key=pending.shift();if(ctx.status(key)!=="new")continue;const lines=s.manualReview?ctx.reviewExamples(key):s.plan.examples[key];if(lines.length!==3){deferred.push(key);continue}
      s={...s,phase:"example",queue:pending,deferred,training:key,trainingExamples:lines,exampleIndex:0,heardMask:0,awaitingAdvance:false};found=true;break}
     if(found){audio=s.running?"play":"stop";break}
     if(s.manualReview){const {key,wasCompleted}=s.manualReview;s=base(s,{completed:wasCompleted,running:false});audio="stop";notice=ctx.status(key)==="taught"?"review-complete":"review-incomplete";effects.push({type:"REVIEW_NOTICE",key,wasCompleted});break}
     // covered is initially empty for each preview; only leaving a real
     // example unit adds to it. Deferred/ineligible units do not count.
     // A known sentence (or an entirely ineligible plan) goes straight on.
     if(s.covered.length===0){nextStory();break}
     s={...s,phase:"replay",queue:[],deferred,training:null,trainingExamples:[],exampleIndex:0,heardMask:0};audio=s.running?"play":"stop";break;
    }
   case "START_REVIEW":
    if(ctx.status(event.key)!=="new")break;
    s=base(s,{manualReview:{key:event.key,wasCompleted:s.manualReview?s.manualReview.wasCompleted:s.completed},completed:false,running:true,queue:[event.key]});select();break;
   case "EXIT_PRACTICE":
    if(s.phase==="example"||s.phase==="replay"){const done=s.manualReview?s.manualReview.wasCompleted:false;s=base(s,{completed:done,running:false});audio="stop";notice="return-story"}break;
   case "JUMP":reposition(event.position);break;
   case "MODE":s.mode=event.mode==="story"?"story":"tutor";reposition(s.position);break;
   case "RESET_UNIT":
    if(!rowActions(ctx.status(event.key)).reset)break;
    effects.push({type:"RESET_UNIT",key:event.key});
    if(s.phase==="example"||s.phase==="replay"){const done=s.manualReview?s.manualReview.wasCompleted:s.completed;s=base(s,{completed:done,running:false});audio="stop"}break;
   case "SET_STATUS":
    if(event.status==="new"){return transition(old,{type:"RESET_UNIT",key:event.key},ctx)}
    if(!["known","assumed","taught"].includes(event.status))throw Error("Invalid knowledge status");
    effects.push({type:"SET_STATUS",key:event.key,status:event.status});
    if(s.phase==="example"||s.phase==="replay"){const done=s.manualReview?s.manualReview.wasCompleted:s.completed;s=base(s,{completed:done,running:false});audio="stop"}break;
   case "DISCARD":
    if(s.phase==="example"||s.phase==="replay"){const completed=s.manualReview?s.manualReview.wasCompleted:s.completed;s=base(s,{completed,running:false});audio="stop"}break;
   case "RESET_TEXT":
   case "RESTORE_PROGRESS": {
    const snapshot=event.snapshot;
    if(!snapshot||!Number.isInteger(snapshot.position)||snapshot.position<0||snapshot.position>=ctx.total||!["tutor","story"].includes(snapshot.mode)||typeof snapshot.completed!=="boolean")throw Error("Invalid progress snapshot");
    if(type==="RESET_TEXT"&&(snapshot.position!==0||snapshot.mode!=="tutor"||snapshot.completed))throw Error("Text reset must return to initial cursor");
    s=base(s,{position:snapshot.position,mode:snapshot.mode,completed:snapshot.completed,running:false});effects.push({type:"RESTORE_MEMORY",snapshot});audio="stop";notice=type==="RESET_TEXT"?"reset-text":"restored-progress";break;
   }
   case "RESET_ALL":s=base(s,{position:0,mode:"tutor",completed:false,running:false});effects.push({type:"CLEAR_MEMORY"});audio="stop";notice="reset-all";break;
   default:throw Error("Unknown event "+type);
  }
  assert(s,ctx.total);return {state:s,effects,audio,notice,render};
 }
 return {transition,actions,rowActions,assert,buildPlan,verifyPlan,checkpoint,travel,historyLimit,hydrate,pyramidProgress,speechTransition,speechObservation};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=TutorMachine;
