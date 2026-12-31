// Test the actual delivered HTML and code, across fresh documents, older
// storage, failed capability calls, disabled controls and native-dialog fallback.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const dist=path.join(__dirname,'../dist');
const html=fs.readFileSync(path.join(dist,'index.html'),'utf8');
const inline=html.match(/<script id="tutorBundle">([\s\S]*?)<\/script>/)[1];
const backup=fs.readFileSync(path.join(dist,html.match(/<script src="([^"]+)" defer>/)[1]),'utf8');
const markup=html.slice(0,html.indexOf('<script id="tutorBundle">'));
const controls=[...markup.matchAll(/<([a-z][\w-]*)\b([^>]*\bid="([^"]+)"[^>]*)>/gi)];
class Element{
 constructor(tag='span',attrs=''){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.value='';this.textContent='';this.disabled=/\bdisabled\b/.test(attrs);this.hidden=/\bhidden\b/.test(attrs);this.open=false;this.classList={add(){},remove(){}}}
 append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x;this.textContent=''}
 setAttribute(k,v){if(k==='open')this.open=true;else this[k]=v}
 removeAttribute(k){if(k==='open')this.open=false;else delete this[k]}
 querySelectorAll(){return []}showModal(){this.open=true}close(){this.open=false}scrollIntoView(){}
 click(){if(!this.disabled){assert.equal(typeof this.onclick,'function','Enabled control has no click handler: '+this.tagName);this.onclick()}}
}
const fixture={position:12,memory:{"报道":"known","路透社":"taught"},introduced:["路透社"],rate:1.1,cardSpeed:65,progressHistory:{undo:[{position:4,mode:"tutor",completed:false,memory:{"报道":"known"},introduced:[]}],redo:[]}};
const cases=[
 ['fresh',null,0],['previous version',JSON.stringify(fixture),12],['malformed JSON','{broken',0],['null','null',0],['array','[]',0],
 ['malformed fields',JSON.stringify({position:999,completed:"true",memory:[1],introduced:{},voices:42,progressHistory:{undo:[null,{},false]},rate:{},cardSpeed:-100}),13],
 ['completed',JSON.stringify({position:13,completed:true}),13],['storage throws',null,0,'storage'],
 ['no synthesis',JSON.stringify(fixture),12,'noSpeech'],['speech getter throws',JSON.stringify(fixture),12,'getter'],
 ['voice list malformed',JSON.stringify(fixture),12,'voices'],['speech cancel throws',JSON.stringify(fixture),12,'cancel'],['no native dialog',JSON.stringify(fixture),12,'dialog'],['audio session getter throws',JSON.stringify(fixture),12,'sessionGetter'],['audio session setter throws',JSON.stringify(fixture),12,'sessionSetter']
];
function launch([name,persisted,start,fail],mode){
 const els=new Map(controls.map(([_,tag,attrs,id])=>[id,new Element(tag,attrs)]));const get=id=>els.get(id)||null;
 assert.equal(els.size,controls.length,'duplicate HTML ids');
 get('appReady').textContent='Loading';
 for(const id of ['resetProgress','resetText','openBackup','play','next','openVocab'])assert.equal(get(id).disabled,true,'Cold controls enabled before boot');
 assert.ok(markup.includes('路透社报道，委内瑞拉正在发生变化。')&&markup.includes('lù tòu shè bào dào'),'No visible Chinese and pinyin fallback before JS');
 if(fail==='dialog')for(const id of ['vocabDialog','resetDialog']){get(id).showModal=undefined;get(id).close=undefined}
 let value=persisted,speeches=[],writes=0;
 class Utterance{constructor(text){this.text=text}}
 const synth={getVoices(){if(fail==='voices')return [null];return []},cancel(){if(fail==='cancel')throw Error('blocked')},speak(u){speeches.push(u)}};
 const window={addEventListener(){},SpeechSynthesisUtterance:Utterance};
 if(fail==='sessionGetter')window.navigator={get audioSession(){throw Error('blocked')}};
 if(fail==='sessionSetter')window.navigator={audioSession:{state:'inactive',get type(){return 'auto'},set type(v){throw Error('blocked')}}};
 Object.defineProperty(window,'speechSynthesis',{get(){if(fail==='getter')throw Error('blocked');return fail==='noSpeech'?null:synth}});
 const document={getElementById:get,createElement:t=>new Element(t),querySelectorAll:()=>[]};
 const c=vm.createContext({window,document,SpeechSynthesisUtterance:Utterance,localStorage:{getItem(){if(fail==='storage')throw Error('denied');return value},setItem(k,v){if(fail==='storage')throw Error('denied');value=v;writes++}},Option:class{constructor(text,value){this.text=text;this.value=value}},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},performance:{now:()=>0},console});
 vm.runInContext(mode==='inline'?inline:backup,c);
 assert.equal(get('appReady').textContent,'Ready',name);assert.equal(get('bootNotice').hidden,true);
 assert.equal(get('sentenceCount').textContent,'Sentence '+(start+1)+' of 14');
 const visible=()=>{const letters=get('sentence').children.flatMap(x=>x.children);assert.ok(letters.length>0,name+' no Han');assert.ok(letters.every(e=>/^[\u3400-\u9fff]$/.test(e.children[0].textContent)&&e.children[1].className==='py'&&e.children[1].textContent),name+' no pinyin')};
 visible();assert.equal(writes,0,'Startup must not overwrite stored progress');
 assert.ok(get('englishMeaning').hidden&&get('exampleMeaning').hidden);
 const playHandler=get('play').onclick;
 vm.runInContext(backup,c);assert.equal(get('play').onclick,playHandler,'Backup initialized twice');
 get('resetProgress').click();assert.ok(get('resetDialog').open,name+' reset did not open');
 if(name==='previous version')assert.ok(get('resetDetails').textContent.includes('2 saved entries'));
 get('cancelReset').click();assert.ok(!get('resetDialog').open);assert.equal(value,persisted);
 get('openBackup').click();assert.ok(get('backupDialog').open);get('showMemoryJSON').click();assert.match(get('exportMemoryJSON').value,/lingua-pyramid-learning-memory/);get('closeBackup').click();assert.equal(value,persisted);
 get('resetText').click();assert.ok(get('resetDialog').open);assert.equal(get('preserveSharedRow').hidden,false);get('cancelReset').click();assert.equal(value,persisted);
 get('openVocab').click();assert.ok(get('vocabDialog').open);get('closeVocab').click();
 get('resetProgress').click();get('confirmReset').click();
 assert.equal(get('sentenceCount').textContent,'Sentence 1 of 14');visible();assert.equal(get('resetDialog').open,false);
 if(fail!=='storage'){const after=JSON.parse(value);assert.deepEqual(after.memory,{});assert.equal(after.position,0)}
 if(start!==0){assert.equal(get('undoReset').disabled,false);get('undoReset').click();assert.equal(get('sentenceCount').textContent,'Sentence '+(start+1)+' of 14');visible();get('redoReset').click();assert.equal(get('sentenceCount').textContent,'Sentence 1 of 14')}
 assert.equal(get('pyramidProgress').hidden,true);get('next').click();visible();assert.match(get('phase').textContent,/Example 1 of 3/);assert.equal(get('pyramidProgress').hidden,false);assert.match(get('pyramidProgress').textContent,/^Unit 1\/\d+$/);assert.equal(get('exampleProgress').textContent,'Example 1/3');assert.equal(get('exampleProgress').hidden,false);
 get('play').click();
 if(!['noSpeech','getter'].includes(fail)){assert.equal(speeches.length,1);assert.equal(speeches[0].lang,'zh-CN')}else assert.match(get('status').textContent,/unavailable/i);
}
for(const f of cases)for(const mode of ['inline','backup'])launch(f,mode);
console.log('Startup artifact checks:',cases.length*2,'independent boots; both atomic HTML and external fallback, Han+pinyin, enabled controls, reset/cancel/undo/redo, navigation, storage and speech faults.');
