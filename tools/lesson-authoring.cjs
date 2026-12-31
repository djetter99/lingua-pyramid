#!/usr/bin/env node
'use strict';
// Data-only pack importer. Never execute an authored pack as JavaScript.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const Machine=require('../dist/state-machine.js');
const corpusPath=path.join(__dirname,'../dist/corpus.js');
const declarations={
 rows:['const practiceLines=','.map(unpackLine);'],
 lessons:['const lessonCatalog=','.map(l=>({...l,lines:l.lines.map(i=>practiceLines[i])}));'],
 dictionary:['const dictionary=new Map(',');'],
 glosses:['const glosses=new Map(',');'],
 targets:['const targets=new Set(',');'],
 skills:['const skills=new Map(','.map(([key,s])=>[key,{...s,match:new RegExp(s.source,s.flags)}]));'],
 practice:['const practiceCorpus=new Map(','.map(([key,ids])=>[key,ids.map(i=>practiceLines[i])]));'],
 breakdowns:['const breakdowns=new Map(',');'],
 exampleBreakdowns:['const exampleBreakdowns=new Map(','.map(([key,rows])=>[key,new Map(rows)]));']
};
const must=(v,message)=>{if(!v)throw Error(message)};
const nonempty=v=>typeof v==='string'&&!!v.trim();
const english=v=>nonempty(v)&&/[a-z]/i.test(v)&&!/\p{Script=Han}/u.test(v);
const han=v=>nonempty(v)&&/^\p{Script=Han}+$/u.test(v);
const punct=/^[，。！？、：；]+$/u;
const unique=a=>new Set(a).size===a.length;
function parse(source){
 const out={};
 for(const [k,[pre,suffix]] of Object.entries(declarations)){
  const lines=source.split('\n').filter(l=>l.startsWith(pre));must(lines.length===1,'Missing or duplicate corpus declaration '+k);
  const line=lines[0].trimEnd();must(line.endsWith(suffix),'Unexpected corpus encoding '+k);
  out[k]=JSON.parse(line.slice(pre.length,-suffix.length));
 }
 return out;
}
function serialize(source,data){
 const replacements=new Map(Object.entries(declarations).map(([k,[start,end]])=>[start,start+JSON.stringify(data[k])+end]));
 return source.split('\n').map(l=>{const p=[...replacements.keys()].find(k=>l.startsWith(k));return p?replacements.get(p):l}).join('\n');
}
function unpack(row,where){
 must(Array.isArray(row)&&row.length===4&&row.every(x=>typeof x==='string'),where+': invalid packed row');
 const [zh,py,en,speaker]=row;
 must(nonempty(zh)&&nonempty(py),where+': missing Chinese or pinyin');
 const tokens=zh.trim().split(/\s+/),syllables=py.trim().split(/\s+/);
 must(tokens.every(t=>han(t)||punct.test(t)),where+': use Han words or separated Chinese punctuation');
 must(syllables.every(t=>/^[\p{Script=Latin}\p{M}]+$/u.test(t)),where+': pinyin must be spaced Latin syllables with tone marks');
 must(tokens.filter(t=>!punct.test(t)).reduce((n,t)=>n+[...t].length,0)===syllables.length,where+': Han/pinyin syllable count mismatch');
 return {zh:tokens.join(''),tokens:tokens.filter(t=>!punct.test(t)),en,speaker};
}
function indexed(data){
 const dict=new Map(data.dictionary),gloss=new Map(data.glosses),target=new Set(data.targets),skills=new Map(data.skills.map(([k,s])=>[k,{...s,regex:new RegExp(s.source,s.flags)}])),practice=new Map(data.practice),breakdown=new Map(data.breakdowns);
 const rows=data.rows.map((r,i)=>unpack(r,'row '+i));
 const keys=line=>[...new Set([...line.tokens,...[...skills].filter(([,s])=>s.regex.test(line.zh)).map(([k])=>k)])];
 const at=i=>{must(Number.isInteger(i)&&!!rows[i],'Invalid row reference '+i);return rows[i]};
 return {dict,gloss,target,skills,practice,breakdown,rows,keys,at};
}
function checkCorpus(data){
 for(const k of ['dictionary','glosses','skills','practice','breakdowns','exampleBreakdowns'])must(unique(data[k].map(r=>r[0])),'Duplicate '+k+' key');
 must(unique(data.targets),'Duplicate target');must(unique(data.lessons.map(l=>l.id)),'Duplicate lesson id');
 const u=indexed(data);
 for(const [k,v] of u.dict){must(nonempty(v),'Missing pinyin '+k);must(english(u.gloss.get(k)),'Missing English gloss '+k)}
 for(const [k,ids] of u.practice){
  must(u.dict.has(k),'Practice without dictionary key '+k);
  const lines=ids.map(u.at);must(unique(lines.map(l=>l.zh)),'Duplicate examples '+k);
  if(u.target.has(k))must(lines.length===3,'Exactly three examples required: '+k);
  for(const l of lines){must(english(l.en),'Missing English example '+k);must(u.keys(l).includes(k),'Example misses focus '+k);for(const key of u.keys(l))must(u.dict.has(key),'Unknown example key '+key)}
 }
 for(const k of u.target){must(u.dict.has(k)&&u.practice.has(k),'Missing target data '+k)}
 for(const l of data.lessons)for(const i of l.lines){const line=u.at(i);must(!line.en,'English in original sentence '+l.id);for(const key of u.keys(line))must(u.dict.has(key),'Unknown reading key '+key)}
 return {lessons:data.lessons.length,targets:u.target.size,examples:data.practice.reduce((n,[,ids])=>n+ids.length,0),legacyMissingPatternBreakdowns:[...u.skills.keys()].filter(k=>u.target.has(k)&&!u.breakdown.has(k))};
}
function breakdown(b,where){
 must(b&&typeof b==='object'&&['parts','relation','explain'].every(k=>english(b[k])),where+': English parts, relation, and explanation required');
 return {parts:b.parts,relation:b.relation,explain:b.explain};
}
const esc=s=>s.replace(/[.*+?^$\"{}()|[\]\\]/g,'\\$&');
function mentionOnly(k,line){
 if(k.startsWith('@'))return false;
 // Narrow, deliberately conservative rejection of the reported empty carrier.
 const regex=new RegExp('^(?:我|你|他|她|我们|他们)(?:(?:会|能|可以)(?:说|读|写)|(?:认识|学会|记得))'+esc(k)+'[。！？]?$','u');
 return regex.test(line.zh);
}
function appendPack(original,pack){
 const data=structuredClone(original);must(pack&&typeof pack==='object'&&pack.lesson&&Array.isArray(pack.units),'Pack needs lesson and units');
 must(!/<\/script\b/i.test(JSON.stringify(pack)),'Unsafe script-closing text in pack');
 const l=pack.lesson;must(typeof l.id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(l.id),'Invalid lesson id');must(!data.lessons.some(x=>x.id===l.id),'Lesson ID already exists');
 for(const f of ['title','name','pickerLabel','description'])must(nonempty(l[f]),'Missing lesson '+f);must(typeof l.source==='string','Missing source field');
 if(l.source){const url=new URL(l.source);must(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password,'Invalid source URL')}
 must(Array.isArray(l.lines)&&l.lines.length>0,'Lesson must have original sentences');
 must(Array.isArray(l.chapters)&&l.chapters.length>0&&l.chapters[0].start===0,'Chapters must begin at 0');
 l.chapters.forEach((c,i)=>must(nonempty(c.name)&&english(c.en)&&Number.isInteger(c.start)&&c.start>=0&&c.start<l.lines.length&&(!i||c.start>l.chapters[i-1].start),'Invalid chapter '+i));
 const old=new Map(data.dictionary),added=new Set(),warnings=[];
 const addRow=(line,isStory,where)=>{
  must(line&&typeof line==='object',where+': expected sentence');
  must(isStory?line.en===undefined:english(line.en),where+(isStory?': original must not contain English':': full English example required'));
  const row=[line.zh,line.py,isStory?'':line.en,isStory?'N':''];unpack(row,where);data.rows.push(row);return data.rows.length-1;
 };
 for(const u of pack.units){
  must(u&&nonempty(u.key)&&!old.has(u.key)&&!added.has(u.key),'Existing or duplicate unit key: '+u?.key);
  must(['word','phrase','grammar'].includes(u.kind),'Invalid kind for '+u.key);must(nonempty(u.py)&&english(u.gloss),'Missing pinyin/English gloss: '+u.key);
  const word=u.kind==='word';must(word?han(u.key):/^@[a-z0-9]+(?:-[a-z0-9]+)*$/.test(u.key),'Invalid unit key '+u.key);
  if(word)must(u.py.trim().split(/\s+/).length===[...u.key].length&&u.py.trim().split(/\s+/).every(x=>/^[\p{Script=Latin}\p{M}]+$/u.test(x)),'Word pinyin mismatch: '+u.key);
  if(!word){
   must(nonempty(u.label)&&nonempty(u.match),'Pattern needs label and match: '+u.key);
   const re=new RegExp(u.match,'u');must(!re.test(''),'Pattern must not match empty text: '+u.key);
   if(original.lessons.some(x=>x.lines.some(i=>re.test(original.rows[i][0].replace(/\s+/g,'')))))warnings.push('New pattern '+u.key+' also matches an existing reading; review old lesson impact.');
   data.skills.push([u.key,{key:u.key,kind:u.kind,label:u.label,py:u.py,source:u.match,flags:'u'}]);
   data.breakdowns.push([u.key,breakdown(u.breakdown,u.key)]);
  }else if(u.breakdown)data.breakdowns.push([u.key,breakdown(u.breakdown,u.key)]);
  data.dictionary.push([u.key,u.py]);data.glosses.push([u.key,u.gloss]);data.targets.push(u.key);added.add(u.key);
  must(Array.isArray(u.examples)&&u.examples.length===3,'Exactly three examples required: '+u.key);
  const ids=u.examples.map((s,i)=>addRow(s,false,u.key+' example '+(i+1)));
  const per=u.examples.flatMap((s,i)=>s.breakdown?[[data.rows[ids[i]][0].replace(/\s+/g,''),breakdown(s.breakdown,u.key+' example '+(i+1))]]:[]);
  if(per.length)data.exampleBreakdowns.push([u.key,per]);data.practice.push([u.key,ids]);
 }
 const ids=l.lines.map((s,i)=>addRow(s,true,l.id+' sentence '+(i+1)));
 data.lessons.push({id:l.id,title:l.title,name:l.name,pickerLabel:l.pickerLabel,description:l.description,source:l.source,chapters:l.chapters.map(c=>({name:c.name,en:c.en,start:c.start})),lines:ids});
 checkCorpus(data);const v=indexed(data),reached=new Set(),seen=new Set(),reports=[];
 for(const k of added)for(const line of v.practice.get(k).map(v.at)){
  must(!mentionOnly(k,line),'Mention-only example for '+k+': '+line.zh);
  const other=v.keys(line).filter(x=>x!==k&&v.target.has(x));if(other.length>1)warnings.push(k+' example has '+other.length+' additional beginner-new units: '+other.join(', '));
 }
 for(const row of ids){
  const keys=v.keys(v.at(row)),status=k=>v.target.has(k)&&!seen.has(k)?'new':'known',examples=k=>(v.practice.get(k)||[]).map(v.at);
  const plan=Machine.buildPlan(keys,status,examples,v.keys,k=>v.skills.get(k)?.kind==='grammar'?2:v.skills.has(k)?1:0);
  const direct=plan.roots.length,extra=plan.queue.length-direct;
  reports.push({sentence:reports.length+1,direct,exampleOnly:extra,total:plan.queue.length});
  for(const k of plan.queue){reached.add(k);seen.add(k)}
 }
 must([...added].every(k=>reached.has(k)),'Unused new teaching units: '+[...added].filter(k=>!reached.has(k)).join(', '));
 return {data,report:{lesson:l.id,sentences:ids.length,newUnits:added.size,plans:reports,warnings,semanticReviewRequired:true}};
}
function inspect(data){const v=indexed(data);return {lessons:data.lessons.map(l=>({id:l.id,sentences:l.lines.length})),assumed:[...v.dict.keys()].filter(k=>!v.target.has(k)),targets:[...v.target],patterns:data.skills.map(([k,s])=>({key:k,label:s.label,match:s.source}))}}
function main(){
 const [cmd,file]=process.argv.slice(2),source=fs.readFileSync(corpusPath,'utf8'),data=parse(source);
 if(cmd==='inspect')console.log(JSON.stringify(inspect(data),null,2));
 else if(cmd==='check-corpus')console.log(JSON.stringify(checkCorpus(data),null,2));
 else if(cmd==='validate'||cmd==='append'){
  must(file,'Specify a JSON pack');const pack=JSON.parse(fs.readFileSync(file,'utf8'));const {data:next,report}=appendPack(data,pack);
  if(cmd==='append'){const output=serialize(source,next),temp=corpusPath+'.tmp';fs.writeFileSync(temp,output);fs.renameSync(temp,corpusPath)}
  console.log(JSON.stringify(report,null,2));if(cmd==='append')console.log('Corpus updated; rebuild and run verification.');
 }else throw Error('Usage: inspect | check-corpus | validate PACK.json | append PACK.json');
}
if(require.main===module){try{main()}catch(e){console.error('Lesson rejected: '+e.message);process.exitCode=1}}
module.exports={parse,serialize,checkCorpus,appendPack,mentionOnly};
