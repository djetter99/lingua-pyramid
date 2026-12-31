// Exercise the actual browser handlers with an atomic storage fake. No user
// data or saved profile: all knowledge, positions, and backups are synthetic.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
const bundle=html.match(/<script id="tutorBundle">([\s\S]*?)<\/script>/)[1];
class El{constructor(){this.children=[];this.dataset={};this.style={};this.value='';this.classList={add(){},remove(){}}}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x}setAttribute(k,v){this[k]=v}querySelectorAll(){return []}showModal(){this.open=true}close(){this.open=false}scrollIntoView(){}}
let disk=null,attempts=[],fault='none';
function boot(){
 const els=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>[m[1],new El()]));
 const ctx=vm.createContext({window:{addEventListener(){}},document:{getElementById:id=>els.get(id),createElement:()=>new El(),querySelectorAll:()=>[]},
  localStorage:{getItem(){if(fault==='read')throw Error('unavailable');if(fault==='mismatch')return 'null';return disk},setItem(k,v){attempts.push(v);if(fault==='write')throw Error('quota');if(fault!=='mismatch')disk=v}},
  Option:class{constructor(text,value){this.text=text;this.value=value}},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},performance:{now:()=>0},console});
 vm.runInContext(bundle,ctx);
 return {run:s=>vm.runInContext(s,ctx),get:id=>els.get(id)};
}
let a=boot();
const run=s=>a.run(s),get=id=>a.get(id);
const expected=()=>run('JSON.stringify({...captureProgress(),rate,voices:voiceChoices,highlightEnabled,cardSpeed,progressHistory})');
const backup=()=>run('encodeMemory()');
function oneCommit(label,fn){
 const count=attempts.length;fn();assert.equal(attempts.length-count,1,label+' must make exactly one complete storage write');
 assert.equal(attempts.at(-1),expected(),label+' sent an intermediate or incomplete snapshot');
 assert.equal(disk,expected(),label+' mismatch on disk');
}
assert.equal(attempts.length,0,'startup wrote before action');
run('globalThis.testKey=[...dictionary.keys()].find(k=>statusOf(k)==="new");globalThis.otherLesson=lessonCatalog[1].id');
oneCommit('mark known',()=>run('dispatch({type:"SET_STATUS",key:testKey,status:"known"})'));
oneCommit('jump',()=>run('dispatch({type:"JUMP",position:1})'));
oneCommit('switch',()=>run('switchLesson(otherLesson)'));
oneCommit('other jump',()=>run('dispatch({type:"JUMP",position:2})'));
const oldBackup=backup(),oldPrefs=run('JSON.stringify([rate,cardSpeed,voiceChoices,highlightEnabled])');
get('resetProgress').onclick();oneCommit('reset all',()=>get('confirmReset').onclick());const resetBackup=backup();
oneCommit('undo',()=>get('undoReset').onclick());assert.equal(backup(),oldBackup);
oneCommit('redo',()=>get('redoReset').onclick());assert.equal(backup(),resetBackup);
get('openBackup').onclick();get('importMemoryJSON').value=oldBackup;get('importMemoryJSON').oninput();
oneCommit('restore across articles',()=>get('restoreMemory').onclick());assert.equal(backup(),oldBackup);
assert.equal(run('JSON.stringify([rate,cardSpeed,voiceChoices,highlightEnabled])'),oldPrefs);
const before=disk;fault='write';
run('dispatch({type:"JUMP",position:3})');assert.equal(disk,before);assert.match(get('saveStatus').textContent,/not confirmed/);assert.notEqual(expected(),disk);
const unsaved=backup();get('openBackup').onclick();get('showMemoryJSON').onclick();assert.equal(get('exportMemoryJSON').value,unsaved);get('closeBackup').onclick();
fault='none';oneCommit('retry',()=>run('save()'));assert.equal(backup(),unsaved);
fault='read';run('dispatch({type:"JUMP",position:4})');assert.equal(disk,expected());assert.match(get('saveStatus').textContent,/not confirmed/);
fault='mismatch';run('dispatch({type:"JUMP",position:5})');assert.match(get('saveStatus').textContent,/not confirmed/);assert.notEqual(disk,expected());
fault='none';oneCommit('retry readback',()=>run('save()'));
const savedBackup=backup(),savedHistory=run('JSON.stringify(progressHistory)');
const count=attempts.length;a=boot();assert.equal(attempts.length,count);assert.equal(backup(),savedBackup);assert.equal(run('JSON.stringify(progressHistory)'),savedHistory);assert.equal(run('running'),false);assert.equal(run('phase'),'original');
console.log('Persistence real-handler conformance: single complete write for actions/reset/undo/redo/cross-text restore, write rejection, readback rejection/mismatch, retry, backup fallback, reload of full learning and history.');
