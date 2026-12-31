const assert=require('node:assert/strict'),L=require('../dist/lesson-library.js');
const catalog=[{id:'travel',lines:[0,1,2]},{id:'news',lines:[0,1]},{id:'advanced',lines:[0,1]}];
const cursors=l=>l.lines.flatMap((_,position)=>['tutor','story'].flatMap(mode=>(position===l.lines.length-1?[false,true]:[false]).map(completed=>({position,mode,completed}))));
let states=0,edges=0;
for(const a of cursors(catalog[0]))for(const b of cursors(catalog[1]))for(const c of cursors(catalog[2]))for(const lessonId of catalog.map(l=>l.id)){
 const current={lessonId,cursors:{travel:a,news:b,advanced:c}};
 const saved={...current.cursors[lessonId],...current};
 assert.deepEqual(L.normalize(catalog,saved),current);states++;
 for(const p of cursors(L.select(catalog,lessonId)))for(const id of catalog.map(l=>l.id)){
  const switched=L.switchTo(catalog,current,id,p);
  assert.equal(switched.lessonId,id);
  assert.deepEqual(switched.cursors[lessonId],p);
  for(const other of catalog.map(l=>l.id).filter(x=>x!==lessonId))assert.deepEqual(switched.cursors[other],current.cursors[other]);
  const roundtrip=L.switchTo(catalog,switched,lessonId,switched.cursors[id]);
  assert.deepEqual(roundtrip,L.remember(catalog,current,p));
  assert.deepEqual(current.cursors,{travel:a,news:b,advanced:c});edges++;
 }
 const reset=L.reset(catalog,current);assert.equal(reset.lessonId,lessonId);
 for(const entry of Object.values(reset.cursors))assert.deepEqual(entry,{position:0,mode:'tutor',completed:false});
 assert.deepEqual(L.reset(catalog,reset),reset);
 for(const preserveShared of [false,true]){
  const snapshot={...saved,memory:{a:'taught',b:'known',shared:'taught',other:'assumed'},introduced:['a','shared','other']};
  const units=l=>({travel:['a','shared'],news:['b','shared'],advanced:['shared','other']}[l.id]);
  const scoped=L.resetText(catalog,snapshot,units,preserveShared);
  assert.equal(scoped.lessonId,lessonId);
  assert.deepEqual(scoped.cursors[lessonId],{position:0,mode:'tutor',completed:false});
  for(const other of catalog.map(l=>l.id).filter(x=>x!==lessonId))assert.deepEqual(scoped.cursors[other],current.cursors[other]);
  assert.deepEqual(L.resetText(catalog,scoped,units,preserveShared),scoped);
 }
}
assert.deepEqual(L.normalize(catalog,{position:1,mode:'story'}),{lessonId:'travel',cursors:{travel:{position:1,mode:'story',completed:false},news:{position:0,mode:'tutor',completed:false},advanced:{position:0,mode:'tutor',completed:false}}});
assert.equal(L.normalize(catalog,{lessonId:'news',position:999,completed:true}).cursors.news.position,1);
assert.equal(L.normalize(catalog,{lessonId:'unknown',position:-99}).lessonId,'travel');
console.log('Library exhaustive finite model: '+states+' states, '+edges+' switch edges; bounds, migration, isolation, round trip, reset idempotence verified.');

// Pointwise exhaustive model of scope: membership in every combination
// of three texts, all persisted knowledge statuses, intro flags, and options.
let membershipCases=0;
for(let membership=0;membership<8;membership++)for(const status of [undefined,'new','assumed','known','taught'])for(const introduced of [false,true])for(const id of catalog.map(l=>l.id))for(const preserveShared of [false,true]){
 const index=catalog.findIndex(l=>l.id===id);
 const member=(membership&(1<<index))!==0, inOther=(membership&~(1<<index))!==0;
 const scope=member&&(!preserveShared||!inOther);
 const units=l=>(membership&(1<<catalog.indexOf(l)))?['k']:[];
 const before={lessonId:id,position:0,mode:'tutor',completed:false,cursors:{},memory:status===undefined?{}:{k:status},introduced:introduced?['k']:[]};
 const after=L.resetText(catalog,before,units,preserveShared);
 assert.equal(Object.hasOwn(after.memory,'k'),status!==undefined&&!scope);
 if(!scope&&status!==undefined)assert.equal(after.memory.k,status);
 assert.equal(after.introduced.includes('k'),introduced&&!scope);
 assert.deepEqual(before.memory,status===undefined?{}:{k:status});
 assert.equal(before.introduced.includes('k'),introduced);
 membershipCases++;
}
console.log("Scoped reset pointwise model:",membershipCases,"membership/status/introduction cases plus 1728 independent cursor cases; noninterference and idempotence verified.");

// Undo/redo are exact snapshot restoration, including independent cursors
// and old shared knowledge even when a different text was selected afterward.
const M=require('../dist/state-machine.js'),units=l=>({travel:['a','shared'],news:['b','shared'],advanced:['c','shared']}[l.id]);
let historyCases=0;
for(const id of catalog.map(l=>l.id))for(const keep of [false,true]){
 const initial={lessonId:id,position:1,mode:'story',completed:false,cursors:{travel:{position:1,mode:'tutor',completed:false},news:{position:1,mode:'tutor',completed:true},advanced:{position:1,mode:'story',completed:true}},memory:{a:'known',b:'taught',c:'assumed',shared:'taught'},introduced:['a','b','c','shared']};
 const canonical={...initial,...L.normalize(catalog,initial)};
 const after=L.resetText(catalog,canonical,units,keep),h=M.checkpoint({undo:[],redo:[]},canonical);
 const undo=M.travel(h,after,'undo');assert.deepEqual(undo.snapshot,canonical);
 const redo=M.travel(undo.history,canonical,'redo');assert.deepEqual(redo.snapshot,after);
 historyCases++;
}
console.log("Scoped reset full-snapshot undo/redo:",historyCases,"cases passed.");

// Portable backup: cross every persisted cursor with status/introduction classes.
let backupCases=0;const exists=k=>['上海','@de','美国'].includes(k);
for(const a of cursors(catalog[0]))for(const b of cursors(catalog[1]))for(const c of cursors(catalog[2]))for(const lessonId of catalog.map(l=>l.id))for(const status of [undefined,'new','assumed','known','taught'])for(const intro of [false,true]){
 const current={lessonId,cursors:{travel:a,news:b,advanced:c}},snapshot={...current.cursors[lessonId],...current,memory:status===undefined?{}:{"上海":status},introduced:intro?['上海']:[]};
 const raw=L.encodeBackup(catalog,snapshot,exists),decoded=L.decodeBackup(catalog,raw,exists);
 assert.deepEqual(decoded,snapshot);
 assert.equal(L.encodeBackup(catalog,decoded,exists),raw);
 backupCases++;
}
const good={lessonId:'travel',...L.cursor(catalog[0],{}),cursors:L.normalize(catalog,{}).cursors,memory:{"上海":"known","@de":"taught"},introduced:['上海','@de']};
const json=L.encodeBackup(catalog,{...good,rate:1.2,token:'secret',progressHistory:{undo:[good]},running:true},exists);
assert.ok(!json.includes('secret')&&!json.includes('progressHistory')&&!json.includes('running')&&!json.includes('rate'));
const invalid=[v=>v.version=2,v=>v.format='other',v=>v.progress.memory.unknown='known',v=>v.progress.memory['上海']='wrong',v=>v.progress.introduced.push('unknown'),v=>v.progress.introduced.push('上海'),v=>v.progress.cursors.travel.position=-1,v=>v.progress.cursors.news.completed=true,v=>v.progress.lessonId='unknown',v=>delete v.progress.cursors.travel,v=>v.progress.position=1,v=>v.progress.cursors.unknown={position:0,mode:'tutor',completed:false}];
for(const mutate of invalid){const v=JSON.parse(json);mutate(v);assert.throws(()=>L.decodeBackup(catalog,JSON.stringify(v),exists));}
assert.throws(()=>L.decodeBackup(catalog,'broken',exists));assert.throws(()=>L.decodeBackup(catalog,'x'.repeat(2000001),exists));
const extended=[...catalog,{id:'future',lines:[0]}];assert.deepEqual(L.decodeBackup(extended,json,exists).cursors.future,{position:0,mode:'tutor',completed:false});
console.log('Portable learning backup:',backupCases,'round-trip cases, canonical serialization, 14 invalid payloads rejected, new-text migration and exclusion of preferences/history/credentials passed.');
