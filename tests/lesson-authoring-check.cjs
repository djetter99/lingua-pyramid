// Synthetic, independent examples: no external news text or personal memory.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const A=require('../tools/lesson-authoring.cjs');
const source=fs.readFileSync(path.join(__dirname,'../dist/corpus.js'),'utf8'),base=A.parse(source);
const candidates=[['雨伞','yǔ sǎn','umbrella'],['雨衣','yǔ yī','raincoat'],['水壶','shuǐ hú','water bottle'],['帐篷','zhàng peng','tent'],['围巾','wéi jīn','scarf']];
const [word,wordPy,meaning]=candidates.find(([k])=>!base.dictionary.some(([x])=>k===x))||[];assert.ok(word,'Add another synthetic fixture word');
let fixture={
 lesson:{id:'synthetic-authoring-test',title:'雨伞',name:'Synthetic weather lesson',pickerLabel:'Weather test',description:'Original test only.',source:'',chapters:[{name:'开始',en:'Start',start:0}],lines:[{zh:'我 有 雨伞 。',py:'wǒ yǒu yǔ sǎn'}]},
 units:[{key:word,kind:'word',py:'yǔ sǎn',gloss:'umbrella',examples:[{zh:'我 有 雨伞 。',py:'wǒ yǒu yǔ sǎn',en:'I have an umbrella.'},{zh:'他 没有 雨伞 。',py:'tā méi yǒu yǔ sǎn',en:'He does not have an umbrella.'},{zh:'雨伞 很 大 。',py:'yǔ sǎn hěn dà',en:'The umbrella is large.'}]}]
};
// Fixture values can move to another everyday noun when future content adds it.
fixture=JSON.parse(JSON.stringify(fixture).replaceAll('雨伞',word).replaceAll('yǔ sǎn',wordPy).replaceAll('umbrella',meaning));
fixture.units[0].key=word;
const result=A.appendPack(base,fixture);assert.equal(result.data.lessons.length,base.lessons.length+1);assert.equal(result.report.newUnits,1);assert.equal(result.report.plans[0].direct,1);assert.equal(result.report.plans[0].exampleOnly,0);
const serialized=A.serialize(source,result.data);assert.deepEqual(A.parse(serialized),result.data);
const ctx=vm.createContext({});vm.runInContext(serialized,ctx);assert.equal(vm.runInContext('lessonCatalog.at(-1).id',ctx),fixture.lesson.id);assert.equal(vm.runInContext('contextualCandidates('+JSON.stringify(word)+').length',ctx),3);
assert.deepEqual(A.parse(source),base,'Validation must be read-only');
const reject=(change,pattern)=>{const p=structuredClone(fixture);change(p);assert.throws(()=>A.appendPack(base,p),pattern)};
reject(p=>p.units[0].examples.pop(),/Exactly three/);
reject(p=>p.units[0].examples[1]=p.units[0].examples[0],/Duplicate examples/);
reject(p=>p.units[0].examples[0].en='',/English/);
reject(p=>p.units[0].examples[0].en='我有雨伞',/English/);
reject(p=>p.units[0].examples[0].py='wǒ yǒu yǔ',/syllable count/);
reject(p=>p.units[0].examples[0]={zh:'我 有 书 。',py:'wǒ yǒu shū',en:'I have a book.'},/misses focus/);
reject(p=>p.units[0].examples[0]={zh:'我 会 说 '+word+' 。',py:'wǒ huì shuō '+wordPy,en:'I can say '+meaning+'.'},/Mention-only/);
reject(p=>p.units[0].examples[0]={zh:'我 有 '+word+' 魔法 。',py:'wǒ yǒu '+wordPy+' mó fǎ',en:'I have '+meaning+' magic.'},/Unknown example key/);
reject(p=>p.lesson.lines[0].en='I have an umbrella.',/must not contain English/);
reject(p=>p.lesson.id=base.lessons[0].id,/already exists/);
reject(p=>p.units[0].key='我',/Existing or duplicate unit/);
reject(p=>p.units.push({...p.units[0]}),/duplicate unit/);
reject(p=>p.lesson.chapters[0].start=1,/begin at 0/);
reject(p=>{p.lesson.lines=[{zh:'我 有 书 。',py:'wǒ yǒu shū'}]},/Unused new teaching units/);
reject(p=>{p.units[0].kind='grammar';p.units[0].key='@rain-pattern';p.units[0].label='有……';p.units[0].match='有'},/English parts/);
const dep=structuredClone(fixture);dep.units[0].examples[0]={zh:'我 有 红色 '+word+' 。',py:'wǒ yǒu hóng sè '+wordPy,en:'I have a red '+meaning+'.'};
const dkey='红色';
if(!base.dictionary.some(([k])=>k===dkey)){
 dep.units.push({key:dkey,kind:'word',py:'hóng sè',gloss:'red (color)',examples:[
  {zh:'是 红色 。',py:'shì hóng sè',en:'It is red.'},
  {zh:'我 喜欢 红色 。',py:'wǒ xǐ huan hóng sè',en:'I like red.'},
  {zh:'这个 是 红色 。',py:'zhè ge shì hóng sè',en:'This one is red.'}
 ]});
 const r=A.appendPack(base,dep).report;assert.equal(r.plans[0].direct,1);assert.equal(r.plans[0].exampleOnly,1);
}
console.log('Authoring tool: valid synthetic pack, serialization and runtime load, read-only preflight, bad examples, duplicate IDs, missing support, original translation exclusion and prerequisite closure checks passed.');
