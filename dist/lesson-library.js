// Pure library state, independent from the lesson navigation/audio machine.
// A cursor is local to one text; learned vocabulary is deliberately global.
const LessonLibrary=(()=>{
 const record=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
 const select=(catalog,id)=>catalog.find(l=>l.id===id)||catalog[0];
 const cursor=(lesson,value)=>{const v=record(value),position=Number.isInteger(v.position)?Math.max(0,Math.min(lesson.lines.length-1,v.position)):0;return {position,mode:v.mode==="story"?"story":"tutor",completed:v.completed===true&&position===lesson.lines.length-1}};
 function normalize(catalog,value){
  const v=record(value),lesson=select(catalog,v.lessonId),prior=record(v.cursors);
  return {lessonId:lesson.id,cursors:Object.fromEntries(catalog.map(l=>[l.id,cursor(l,l.id===lesson.id?v:prior[l.id])]))};
 }
 function remember(catalog,state,value){const l=select(catalog,state.lessonId);return {...state,cursors:{...state.cursors,[l.id]:cursor(l,value)}}}
 function switchTo(catalog,state,id,current){const next=remember(catalog,state,current);return {...next,lessonId:select(catalog,id).id}}
 function reset(catalog,state){return {lessonId:state.lessonId,cursors:Object.fromEntries(catalog.map(l=>[l.id,cursor(l,{})]))}}
 // Scoped reset is a durable-state transformation. Scope is derived from
 // original text membership, never from a mutable UI filter/search result.
 function resetTextScope(catalog,id,unitsFor,preserveShared=false){
  const lesson=select(catalog,id),own=new Set(unitsFor(lesson));
  if(preserveShared){
   const other=new Set(catalog.filter(l=>l.id!==lesson.id).flatMap(l=>[...unitsFor(l)]));
   return new Set([...own].filter(k=>!other.has(k)));
  }
  return own;
 }
 function resetText(catalog,current,unitsFor,preserveShared=false){
  const lib=normalize(catalog,current),id=lib.lessonId,lesson=select(catalog,id);
  const scope=resetTextScope(catalog,id,unitsFor,preserveShared);
  const next=cursor(lesson,{});
  return {...current,...next,...lib,cursors:{...lib.cursors,[id]:next},
   memory:Object.fromEntries(Object.entries(record(current.memory)).filter(([k])=>!scope.has(k))),
   introduced:(Array.isArray(current.introduced)?current.introduced:[]).filter(k=>!scope.has(k))};
 }
 // Portable, versioned learning-only snapshot (no device preferences, no
 // transient playback, no access tokens, no local undo history).
 const backupFormat="lingua-pyramid-learning-memory",backupVersion=1;
 const validStatuses=new Set(["new","known","taught","assumed"]);
 const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
 function backupSnapshot(catalog,value,exists){
  if(!object(value)||!catalog.some(l=>l.id===value.lessonId)||!object(value.cursors)||!object(value.memory)||!Array.isArray(value.introduced))throw Error("Missing or invalid learning progress fields.");
  const active=select(catalog,value.lessonId);
  for(const [id,c] of Object.entries(value.cursors)){
   const l=catalog.find(x=>x.id===id);
   if(!l)throw Error("Backup references a text not available in this version: "+id);
   if(!object(c)||!Number.isInteger(c.position)||c.position<0||c.position>=l.lines.length||!["tutor","story"].includes(c.mode)||typeof c.completed!=="boolean"||(c.completed&&c.position!==l.lines.length-1))throw Error("Invalid text cursor: "+id);
  }
  const c=value.cursors[active.id];
  if(!c||c.position!==value.position||c.mode!==value.mode||c.completed!==value.completed)throw Error("Active text cursor does not match backup.");
  for(const [k,v] of Object.entries(value.memory))if(!exists(k)||!validStatuses.has(v))throw Error("Unknown learning key or status: "+k);
  for(const k of value.introduced)if(typeof k!=="string"||!exists(k))throw Error("Unknown introduced learning key: "+String(k));
  if(new Set(value.introduced).size!==value.introduced.length)throw Error("Duplicate introduction records.");
  const lib=normalize(catalog,value);
  return {position:c.position,mode:c.mode,completed:c.completed,...lib,
   memory:Object.fromEntries(Object.entries(value.memory).sort(([a],[b])=>a<b?-1:a>b?1:0)),
   introduced:[...value.introduced].sort()};
 }
 function encodeBackup(catalog,snapshot,exists){
  return JSON.stringify({format:backupFormat,version:backupVersion,progress:backupSnapshot(catalog,snapshot,exists)},null,2)+"\n";
 }
 function decodeBackup(catalog,raw,exists){
  if(typeof raw!=="string"||raw.length>2000000)throw Error("Backup is too large or unreadable.");
  let v;try{v=JSON.parse(raw)}catch{throw Error("This is not valid JSON.")}
  if(!object(v)||v.format!==backupFormat||v.version!==backupVersion)throw Error("Unsupported learning memory file or version.");
  return backupSnapshot(catalog,v.progress,exists);
 }
 return {normalize,remember,switchTo,reset,resetTextScope,resetText,select,cursor,encodeBackup,decodeBackup};
})();
if(typeof module!=="undefined")module.exports=LessonLibrary;
