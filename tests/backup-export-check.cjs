// Actual bundled browser handlers, with independent simulated browser capabilities.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
class El{
 constructor(){this.children=[];this.dataset={};this.style={};this.value='';this.classList={add(){},remove(){}}}
 append(...xs){this.children.push(...xs)} replaceChildren(...xs){this.children=xs}
 setAttribute(k,v){this[k]=v} querySelectorAll(){return []} showModal(){this.open=true} close(){this.open=false}
 scrollIntoView(){} focus(){} select(){this.selected=true} setSelectionRange(a,b){this.range=[a,b]} remove(){this.removed=true}
}
async function test(){
 const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new El()]));
 const store=new Map(),timers=new Map(),downloads=[],shares=[],copies=[],revoked=[];let serial=0,objectURLFail=false,shareReject=null,clipboardReject=false,canShare=true,holdShare=null;
 class MockFile extends Blob{constructor(parts,name,options){super(parts,options);this.name=name}}
 const nav={canShare:()=>canShare,share(data){shares.push(data);if(shareReject)return Promise.reject(shareReject);if(holdShare)return holdShare.promise;return Promise.resolve()},clipboard:{writeText(text){copies.push(text);return clipboardReject?Promise.reject(Error('blocked')):Promise.resolve()}}};
 const c=vm.createContext({document:{body:new El(),getElementById:id=>els.get(id),createElement:t=>{const e=new El();if(t==='a')e.click=()=>downloads.push(e);return e},querySelectorAll:()=>[]},window:{addEventListener(){},navigator:nav},localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},Option:class{constructor(text,value){this.text=text;this.value=value}},Blob,File:MockFile,URL:{createObjectURL(blob){if(objectURLFail)throw Error('blocked');downloads.blob=blob;return 'blob:test'},revokeObjectURL:s=>revoked.push(s)},setTimeout:(f,ms)=>{timers.set(++serial,{f,ms});return serial},clearTimeout:k=>timers.delete(k),setInterval:()=>1,clearInterval(){},performance:{now:()=>0},console});
 vm.runInContext(html.match(/<script id="tutorBundle">([\s\S]*?)<\/script>/)[1],c);
 const get=id=>els.get(id),run=s=>vm.runInContext(s,c),status=()=>get('exportStatus').textContent,encoded=()=>run('encodeMemory()');
 get('openBackup').onclick();const original=encoded(),saved=JSON.stringify([...store]);assert.equal(get('shareMemory').hidden,false);
 get('downloadMemory').onclick();assert.equal(downloads.length,1);assert.equal(downloads[0].download,'learning-memory.json');assert.equal(await downloads.blob.text(),original);assert.equal(downloads[0].removed,true);assert.equal(get('exportMemoryJSON').hidden,false);assert.equal(get('exportMemoryJSON').value,original);assert.match(status(),/Download requested/);assert.ok(!/successfully saved|download complete/i.test(status()));
 const cleanup=[...timers.values()].find(t=>t.ms===60000);assert.ok(cleanup);cleanup.f();assert.deepEqual(revoked,['blob:test']);
 objectURLFail=true;get('downloadMemory').onclick();assert.match(status(),/Download unavailable/);assert.equal(get('exportMemoryJSON').value,original);
 await get('shareMemory').onclick();assert.equal(shares.length,1);assert.equal(shares[0].files[0].name,'learning-memory.json');assert.equal(await shares[0].files[0].text(),original);assert.match(status(),/Share options completed/);
 const cancel=Error('canceled');cancel.name='AbortError';shareReject=cancel;await get('shareMemory').onclick();assert.match(status(),/canceled/);
 shareReject=null;canShare=false;await get('shareMemory').onclick();assert.match(status(),/File sharing unavailable/);assert.equal(shares.length,2);canShare=true;
 await get('copyMemoryJSON').onclick();assert.equal(copies.at(-1),original);assert.match(status(),/copied/);
 clipboardReject=true;await get('copyMemoryJSON').onclick();assert.match(status(),/Select All/);assert.deepEqual(get('exportMemoryJSON').range,[0,original.length]);
 let resolve;holdShare={promise:new Promise(r=>resolve=r)};const pending=get('shareMemory').onclick();get('closeBackup').onclick();get('openBackup').onclick();get('showMemoryJSON').onclick();const fresh=status();resolve();await pending;assert.equal(status(),fresh,'stale share completion replaced new dialog status');
 nav.share=undefined;get('closeBackup').onclick();get('openBackup').onclick();assert.equal(get('shareMemory').hidden,true);assert.equal(get('restoreMemory').disabled,true);
 assert.equal(encoded(),original);assert.equal(JSON.stringify([...store]),saved,'Export must not mutate durable storage');
 console.log('Backup export real handlers: silent download, blocked URL, file payload, cleanup, share success/cancel/unsupported, clipboard success/failure, stale async completion, read-only preservation passed.');
}
test().catch(e=>{console.error(e);process.exitCode=1});
