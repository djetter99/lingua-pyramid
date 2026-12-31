"use strict";
const $=id=>document.getElementById(id);
const STORE="lingua-pyramid-tutor-v1";
let saved=null;try{saved=JSON.parse(localStorage.getItem(STORE)||"null")}catch{}
let library=LessonLibrary.normalize(lessonCatalog,saved);
let activeLesson=LessonLibrary.select(lessonCatalog,library.lessonId);
story=activeLesson.lines;
const startup=TutorMachine.hydrate({...saved,...library.cursors[library.lessonId]},story.length,k=>dictionary.has(k));
function hydrateLibraryHistory(raw){
 const history=raw?.progressHistory||{},clean=stack=>(Array.isArray(stack)?stack:[]).slice(-10).flatMap(x=>{
  if(!x||!Number.isInteger(x.position)||x.position<0||!["tutor","story"].includes(x.mode)||typeof x.completed!=="boolean"||!x.memory||!Array.isArray(x.introduced))return [];
  const lib=LessonLibrary.normalize(lessonCatalog,x),lesson=LessonLibrary.select(lessonCatalog,lib.lessonId);
  if(x.position>=lesson.lines.length)return [];
  const p=TutorMachine.hydrate(x,lesson.lines.length,k=>dictionary.has(k)).progress;
  return [{...p,...lib}];
 });
 return {undo:clean(history.undo),redo:clean(history.redo)};
}
let memory=new Map(Object.entries(startup.progress.memory));
const introduced=new Set(startup.progress.introduced);
let {position,mode,phase,queue,plan,training,exampleIndex,trainingExamples,deferred,running,completed,manualReview,heardMask,awaitingAdvance,reflecting,covered}=startup.state;
let {rate,cardSpeed,highlightEnabled,voices:voiceChoices}=startup.preferences;
let progressHistory=hydrateLibraryHistory(saved),selectedUnit=null;
let clockTicker=null,speechMonitor=null,clockRun=null,clockSerial=0;
let voices=[],synth=null,utterance=null,generation=0,delay=null,ticker=null,watchdog=null;
let speechState={phase:"idle",token:0};
// Temporary fallback only; stored voice preferences are never changed.
const sessionSystemVoice=new Set();
let requestedSpeaker=null,requestedVoice=null;
const SYSTEM_MANDARIN="__system_mandarin__";
try{synth=window.speechSynthesis||null}catch{}
function captureProgress(){const p={position,mode,completed:manualReview?manualReview.wasCompleted:completed,memory:Object.fromEntries(memory),introduced:[...introduced]};return {...p,...LessonLibrary.remember(lessonCatalog,library,p)}}
function updateResetButtons(){$("undoReset").disabled=!progressHistory.undo.length;$("redoReset").disabled=!progressHistory.redo.length}
function progressNotice(message){$("progressNotice").hidden=false;$("progressNotice").textContent=message}
let chapters=activeLesson.chapters;
function renderLessonHeader(){
 $("lessonPicker").value=activeLesson.id;
 $("lessonTitle").textContent=activeLesson.title;
 $("lessonDescription").textContent=activeLesson.description;
 $("lessonSource").hidden=!activeLesson.source;
 if(activeLesson.source)$("lessonSource").href=activeLesson.source;
 $("jump").replaceChildren(...chapters.map(c=>new Option(c.name+" · "+c.en,String(c.start))));
}
for(const l of lessonCatalog)$("lessonPicker").append(new Option(l.pickerLabel||l.title+" · "+l.name,l.id));
renderLessonHeader();
const statusName={assumed:"Assumed known",known:"Marked known",taught:"Taught",new:"New / review"};
const statusOf=w=>memory.get(w)||(targets.has(w)?"new":"assumed");
function save(){
 updateResetButtons();
 // Serialize the full snapshot once and use one synchronous storage write.
 // Never claim confirmation on a failed write or mismatched readback.
 try{
  const payload=JSON.stringify({...captureProgress(),rate,voices:voiceChoices,highlightEnabled,cardSpeed,progressHistory});
  localStorage.setItem(STORE,payload);
  if(localStorage.getItem(STORE)!==payload)throw Error("Storage readback did not match");
  $("saveStatus").textContent="Progress saved on this browser.";
  return true;
 }catch{
  $("saveStatus").textContent="Progress not confirmed saved. Your current memory is still available — use Backup / restore to keep a copy.";
  return false;
 }
}
function getChapter(){return chapters.filter(c=>position>=c.start).at(-1)}

$("mode").value=mode;$("speed").value=String(rate);$("speedValue").textContent=rate.toFixed(2)+"×";
$("cardSpeed").value=String(cardSpeed);$("cardSpeedValue").textContent=cardSpeed+"%";
function readVoices(){if(!synth)return;let available=[];try{available=synth.getVoices()||[]}catch{}voices=available.filter(v=>/^(zh|cmn)([-_]|$)/i.test(v.lang)&&!/HK|yue/i.test(v.lang)).sort((a,b)=>Number(!/^zh[-_]CN|^cmn/i.test(a.lang))-Number(!/^zh[-_]CN|^cmn/i.test(b.lang))||Number(b.localService)-Number(a.localService));
for(const id of ["alternateVoice","narratorVoice"]){const el=$(id);el.replaceChildren(new Option("Automatic (Mandarin)",""),new Option("System Mandarin voice",SYSTEM_MANDARIN));voices.forEach(v=>el.append(new Option(v.name+" · "+v.lang,v.voiceURI)));el.value=voiceChoices[id]===SYSTEM_MANDARIN||voices.some(v=>v.voiceURI===voiceChoices[id])?voiceChoices[id]:"";}
$("voiceHint").textContent=voices.length?voices.length+" compatible voice"+(voices.length===1?"":"s")+" found. Choose different voices if available.":"No Mandarin voice is listed yet. Try playback; if it fails, install a Mandarin voice in device settings."}
// Voice enumeration is optional, and cannot interrupt lesson startup.
function refreshVoices(){try{readVoices()}catch{$("voiceHint").textContent="Voice selection unavailable. You can still navigate the lesson."}}
function initVoices(){if(synth){refreshVoices();try{synth.addEventListener?.("voiceschanged",refreshVoices)}catch{}setTimeout(refreshVoices,800)}else $("status").textContent="Speech synthesis is unavailable. You can still navigate the lesson."}

for(const id of ["alternateVoice","narratorVoice"])$(id).onchange=()=>{voiceChoices[id]=$(id).value;sessionSystemVoice.delete(id==="alternateVoice"?"F":"B");save();if(running)dispatch({type:"REPEAT"})};
function voiceFor(speaker){let id=speaker==="F"?"alternateVoice":"narratorVoice";if(voiceChoices[id]===SYSTEM_MANDARIN)return undefined;let v=voices.find(x=>x.voiceURI===voiceChoices[id]);if(v)return v;const pattern=speaker==="F"?/yunxi|yunyang|male|liang|kangkang|云希|云扬|康康/i:/xiaoxiao|ting.?ting|female|mei.?jia|晓晓|婷婷|美佳/i;return voices.find(x=>pattern.test(x.name))||voices[0]}
function currentLine(){return phase==="example"&&trainingExamples[exampleIndex]?trainingExamples[exampleIndex]:story[position]}
function uniqueWords(line){return [...new Set(line.tokens.filter(t=>!t.punct).map(t=>t.word))]}
function renderSentence(){const line=currentLine(),box=$("sentence"),nodes=[];
const relevant=phase==="example"&&skills.has(training)?[training]:patternHits(line).filter(k=>statusOf(k)==="new");
const ranges=relevant.flatMap(k=>{const m=skills.get(k).match.exec(line.zh);return m?[[m.index,m.index+m[0].length]]:[]});for(const t of line.tokens){if(t.punct){const p=document.createElement("span");p.className="punct";p.textContent=t.word;nodes.push(p);continue}
const unit=document.createElement("button");unit.className="unit "+statusOf(t.word);unit.type="button";unit.setAttribute("aria-label",t.word+" "+t.p.join(" ")+"; "+statusName[statusOf(t.word)]);unit.onclick=()=>openVocab(t.word);[...t.word].forEach((char,i)=>{const letter=document.createElement("span");letter.className="letter"+(ranges.some(([a,b])=>t.start+i>=a&&t.start+i<b)?(phase==="example"&&skills.has(training)?" pattern-focus":" pattern-mark"):"");letter.dataset.offset=String(t.start+i);letter.dataset.wordStart=String(t.start);const z=document.createElement("span");z.textContent=char;const py=document.createElement("span");py.className="py";py.textContent=t.p[i]||"";letter.append(z,py);unit.append(letter)});nodes.push(unit)}
box.replaceChildren(...nodes);
}
function renderWords(){const all=unitKeys(manualReview&&phase==="example"?currentLine():story[position]);const counts={assumed:0,taught:0,new:0,known:0};const lists={word:$("wordList"),phrase:$("phraseList"),grammar:$("grammarList")};Object.values(lists).forEach(el=>el.replaceChildren());
for(const w of all){const state=statusOf(w),kind=skillKind(w);counts[state]++;const b=document.createElement("button");b.className="word-tag "+state+(kind==="word"?"":" pattern-tag");b.textContent=skillLabel(w);b.setAttribute("aria-label",skillLabel(w)+" "+statusName[state]);b.onclick=()=>openVocab(w);lists[kind].append(b)}
$("phraseTier").hidden=!lists.phrase.children.length;$("grammarTier").hidden=!lists.grammar.children.length;
$("knownCount").textContent=counts.assumed+counts.known;$("taughtCount").textContent=counts.taught;$("newCount").textContent=counts.new;$("vocabCount").textContent=[...memory.values()].filter(x=>x==="known"||x==="taught").length;
}
// Practice explanations are derived from the visible card, not from audio
// history. A previous playback must never hide the explanation on revisiting.
function explanationForCard(){
 if(phase!=="example"||!training)return {meaning:"",example:"",parts:"",relation:"",combination:"",support:""};
 const first=exampleIndex===0,b=exampleBreakdowns.get(training)?.get(currentLine().zh)||(first?breakdowns.get(training):null);
 return {meaning:glosses.get(training)||"",example:currentLine().en||"",parts:b?.parts||"",relation:b?.relation||"",combination:b?.explain||"",support:supportKeys(currentLine(),training,[]).map(k=>(dictionary.get(k)||"")+" = "+(glosses.get(k)||"")).join(" · ")};
}
function renderMeaning(){
 const e=explanationForCard(),meaning=$("englishMeaning");meaning.hidden=!e.meaning;meaning.textContent=e.meaning;
 $("exampleMeaning").hidden=!e.example;$("exampleMeaning").textContent=e.example?"English: "+e.example:"";
 $("supportMeaning").hidden=!e.support;$("supportMeaning").textContent=e.support?"Also in this sentence: "+e.support:"";
 $("breakdown").hidden=!e.parts;$("parts").textContent=e.parts;$("relation").textContent=e.relation;$("combination").textContent=e.combination;
}
function renderPyramidProgress(){
 const progress=TutorMachine.pyramidProgress(machineState()),el=$("pyramidProgress"),example=$("exampleProgress"),replay=phase==="replay";
 el.hidden=!progress&&!replay;
 el.textContent=progress?(progress.review?"Review ":"Unit ")+progress.unit+"/"+progress.total:replay?"Second pass":"";
 el.title=progress?"Planned learning unit "+progress.unit+" of "+progress.total:replay?"Second presentation of the original sentence":"";
 el.setAttribute("aria-label",el.title);
 example.hidden=!progress;
 example.textContent=progress?"Example "+progress.example+"/"+progress.examples:"";
 example.title=progress?"Example "+progress.example+" of "+progress.examples:"";
 example.setAttribute("aria-label",example.title);
}
function render(){const chapter=getChapter(),line=story[position],isExample=phase==="example";$("chapter").textContent=chapter.name;$("chapterEn").textContent=chapter.en;$("jump").value=String(chapter.start);$("sentenceCount").textContent="Sentence "+(position+1)+" of "+story.length;const pct=completed?100:Math.floor(position/story.length*100);$("percent").textContent=pct+"%";$("progressFill").style.width=pct+"%";
$("portrait").textContent=isExample?"师":line.speaker==="N"?"闻":line.speaker==="F"?"甲":"乙";$("portrait").className="portrait"+(line.speaker==="F"&&!isExample?" alternate":"");$("speaker").textContent=isExample?"老师":line.speaker==="N"?"新闻":line.speaker==="F"?"说话者甲":"说话者乙";$("speakerPlace").textContent=isExample?(skillKind(training)==="grammar"?"Sentence pattern practice":skillKind(training)==="phrase"?"Phrase practice":"Vocabulary practice"):line.speaker==="N"?"News reading":line.speaker==="F"?"Speaker A":"Speaker B";
$("phase").textContent=isExample?(manualReview?"Review · ":"")+"Example "+(exampleIndex+1)+" of 3":phase==="replay"?"Original · second pass":mode==="tutor"?"Original · preview":"Original sentence";$("phase").className="phase"+(isExample?" training":"");
$("targetIntro").hidden=!isExample;$("targetIntro").textContent=isExample?(skillKind(training)==="grammar"?"Pattern":skillKind(training)==="phrase"?"Phrase":"Word")+" · "+skillLabel(training)+"  "+(dictionary.get(training)||""):"";
renderPyramidProgress();renderMeaning();renderSentence();renderWords();updateControls();
$("cue").textContent=completed?"Lesson complete. Replay whenever you like.":isExample?"Listen to how the "+(skillKind(training)==="grammar"?"sentence pattern":skillKind(training))+" is used.":phase==="replay"?(deferred.length?"Some units need further review; they remain new. Listen again.":"Listen again with the new words and patterns."):running?"Listen to the original text.":"Press play to continue.";
}
function updateControls(){const a=TutorMachine.actions(machineState(),story.length);
$("playIcon").textContent=running?"Ⅱ":"▶";$("playLabel").textContent=running?"Pause":completed?"Replay lesson":phase==="example"?"Resume practice":position===0&&phase==="original"?"Start lesson":"Resume lesson";$("play").setAttribute("aria-label",running?"Pause lesson":"Play lesson");
for(const [id,enabled,label] of [["back",a.back,a.backLabel],["next",a.next,a.nextLabel],["repeat",a.repeat,a.repeatLabel]]){$(id).disabled=!enabled;$(id).title=label;$(id).setAttribute("aria-label",label)}
if($("exitPractice"))$("exitPractice").hidden=!a.exitPractice;
}
// Card dwell is independent of speech speed. Only a completed utterance arms it.
function readingBase(){
 const chinese=[...currentLine().zh].length;
 const english=Object.values(explanationForCard()).filter(Boolean).join(" ");
 const words=english.trim()?english.trim().split(/\s+/).length:0;
 return Math.max(1100,650+chinese*85+words*285);
}
// Silent comprehension budget: grows with spoken characters, independently
// of speech rate, and follows the same card speed multiplier as reading.
function reflectionBase(){
 const chinese=currentLine().tokens.filter(t=>!t.punct).reduce((n,t)=>n+[...t.word].length,0);
 return Math.min(20000,Math.max(6000,4000+chinese*300));
}
function clearClock(){clockSerial++;clearTimeout(delay);clearInterval(clockTicker);delay=clockTicker=null;clockRun=null;try{$("readingClock").hidden=true}catch{}}
function paintClock(){try{if(!clockRun)return;const remain=Math.max(0,clockRun.deadline-performance.now());$("readingClock").hidden=false;$("clockText").textContent=clockRun.reflecting?(cardSpeed===0?"Reflection · manual hold":"Reflection time · next in"):cardSpeed===0?"Reading · manual hold":clockRun.unconfirmed?"Reading · estimated audio timing":"Reading time · next in";$("clockTime").textContent=cardSpeed===0?"Held":(remain/1000).toFixed(1)+"s";$("clockFill").style.width=(cardSpeed===0?clockRun.fraction*100:Math.max(0,Math.min(100,remain/clockRun.duration*100)))+"%"}catch{}}
function speechEvent(type,token=generation,keepFailure=false){
 speechState=TutorMachine.speechTransition(speechState,{type,token,keepFailure});
 try{const el=$("speechState");el.dataset.state=speechState.phase;
 const labels={idle:"",requesting:"Starting Mandarin audio…",speaking:"Speaking · browser confirmed",finished:"",unconfirmed:"",failed:"Audio not confirmed · press Play to retry"};
 $("speechLabel").textContent=labels[speechState.phase];
 el.hidden=speechState.phase==="idle"||speechState.phase==="finished"||speechState.phase==="unconfirmed";}catch{}
}
// Optional browser audio-session compatibility, outside the speech
// transport. No awaiting a media promise between a gesture and speak().
let mediaSession=null,sessionError=false,sessionBefore="",sessionSawActive=false;
let warmAudio=null,warmTimer=null,warmState={phase:"idle",token:0};
function sessionSnapshot(){
 try{return ["active","inactive","interrupted"].includes(mediaSession?.state)?mediaSession.state:"unknown"}catch{return "unknown"}
}
function paintSession(){
 try{
  const state=sessionSnapshot();
  if(state==="active")sessionSawActive=true;
  let type;try{type=mediaSession?.type}catch{}
  const label=mediaSession?(sessionError?"Session configuration unavailable":"Session: "+(type||"unknown")+" · "+state+(sessionBefore?" (was "+sessionBefore+(sessionSawActive?", active observed":"")+")":"")):"Audio session API unavailable";
  const warm={idle:"",requesting:"Waking audio…",speaking:"Wake tone playing",finished:"Wake tone ended · press Play",failed:"Wake tone failed · try Play"}[warmState.phase];
  $("sessionStatus").textContent=warm?label+" · "+warm:label;
 }catch{}
}
function initMediaSession(){
 try{mediaSession=window.navigator?.audioSession||null;if(mediaSession)mediaSession.addEventListener?.("statechange",paintSession)}catch{}
 try{
  const canWake=typeof window.Audio==="function";
  $("sessionTools").hidden=!mediaSession&&!canWake;
  $("wakeAudio").hidden=!canWake;$("wakeAudio").disabled=!canWake;
  paintSession();
 }catch{}
}
function prepareAudioSession(force=false){
 // The API is experimental. Unsupported/throwing hosts keep the exact
 // previous synthesis path; never wait on session state to issue speak.
 if(!mediaSession)return;
 try{sessionBefore=sessionSnapshot();sessionSawActive=false;sessionError=false;
  if(force||mediaSession.type!=="playback")mediaSession.type="playback";
 }catch{sessionError=true}
 paintSession();
}
function warmEvent(type,token=warmState.token){
 warmState=TutorMachine.speechTransition(warmState,{type,token});
 paintSession();
}
function cancelWarmAudio(){
 if(!warmAudio&&warmState.phase==="idle")return;
 const old=warmAudio;warmAudio=null;clearTimeout(warmTimer);warmTimer=null;
 warmEvent("CANCEL",warmState.token+1);
 try{old?.pause()}catch{}
}
function generatedWakeTone(){
 // 140 ms of low-volume, ramped PCM (no network or recorded file).
 const rate=16000,n=Math.floor(rate*.14),bytes=new Uint8Array(44+n*2),dv=new DataView(bytes.buffer);
 const ascii=(offset,str)=>{for(let i=0;i<str.length;i++)bytes[offset+i]=str.charCodeAt(i)};
 ascii(0,"RIFF");dv.setUint32(4,36+n*2,true);ascii(8,"WAVEfmt ");dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);
 dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);ascii(36,"data");dv.setUint32(40,n*2,true);
 for(let i=0;i<n;i++){const ramp=Math.min(1,i/160,(n-1-i)/320);dv.setInt16(44+i*2,Math.round(32767*.055*ramp*Math.sin(2*Math.PI*660*i/rate)),true)}
 let raw="";for(const byte of bytes)raw+=String.fromCharCode(byte);
 return "data:audio/wav;base64,"+btoa(raw);
}
function wakeOutput(){
 // Explicit gesture only, pause the card without navigation or credit.
 if(running)pause("Lesson paused. Wake audio, then press Play.");
 cancelWarmAudio();prepareAudioSession(true);
 const token=warmState.token;warmEvent("REQUEST",token);
 let audio;try{audio=new window.Audio(generatedWakeTone());warmAudio=audio}catch{warmEvent("FAIL",token);return}
 const current=()=>token===warmState.token&&warmAudio===audio;
 const finish=(type)=>{if(!current())return;warmAudio=null;clearTimeout(warmTimer);warmTimer=null;warmEvent(type,token);if(type==="FAIL")try{audio.pause()}catch{}};
 audio.onplaying=()=>{if(current())warmEvent("START",token)};
 audio.onended=()=>finish("END");audio.onerror=()=>finish("FAIL");
 try{const promise=audio.play();promise?.catch(()=>finish("FAIL"));if(current())warmTimer=setTimeout(()=>finish("FAIL"),5000)}catch{finish("FAIL")}
}
function paintSpeechClock(deadline,duration,inferred=false){
 try{$("readingClock").hidden=false;$("clockText").textContent=speechState.phase==="speaking"?"Speaking · reading time follows":inferred?"Voice activity detected · waiting for end":"Waiting for audio to start";const remain=Math.max(0,deadline-performance.now());$("clockTime").textContent=remain>0?"~"+(remain/1000).toFixed(1)+"s":"Finishing…";$("clockFill").style.width=Math.max(0,Math.min(100,remain/duration*100))+"%"}catch{}
}
function armClock(base,token,fraction=1,unconfirmed=false){clearClock();const serial=clockSerial;
 const duration=cardSpeed===0?Infinity:Math.max(500,base*50/cardSpeed);
 clockRun={base,token,duration,fraction,unconfirmed,reflecting,deadline:cardSpeed===0?Infinity:performance.now()+duration*fraction};paintClock();
 if(reflecting)$("cue").textContent="Think through the whole Chinese sentence. Can you understand it using the words and patterns you just practiced?";
 if(cardSpeed===0){$("status").textContent=(reflecting?"Reflection":"Reading")+" hold. Press Next or increase card speed.";return}
 $("status").textContent=reflecting?"Silent reflection — take time to understand the sentence.":unconfirmed?"Speech completion unconfirmed. Timed reading; learning credit withheld.":phase==="replay"?"Reading time before reflection.":"Reading time before the next card.";
 clockTicker=setInterval(paintClock,100);
 delay=setTimeout(()=>{
  if(serial!==clockSerial||token!==generation||!running||!awaitingAdvance)return;
  const wasReflecting=reflecting;dispatch({type:"AUTO_ADVANCE"});
  if(token===generation&&running&&awaitingAdvance&&reflecting&&!wasReflecting)armClock(reflectionBase(),token,1,unconfirmed);
 },duration*fraction);
}
function clearTimers(){clearClock();clearTimeout(watchdog);clearInterval(ticker);clearInterval(speechMonitor);ticker=watchdog=speechMonitor=null}
function cancelAudio(keepFailure=false){
 const previous=utterance;utterance=null;generation++;
 speechEvent("CANCEL",generation,keepFailure);clearTimers();
 // WebKit cancellation callbacks can race subsequent requests. Do not
 // cancel the native queue when this app owns no outstanding utterance.
 if(previous)try{if(synth)synth.cancel()}catch{}
 clearHighlight();
}
function pause(message="Paused. Press play to continue.",speechFailure=false){dispatch({type:"PAUSE",speechFailure});$("status").textContent=message}
function failSpeech(message,token=generation){
 if(token!==generation||!running||awaitingAdvance)return;
 const failedBeforeStart=speechState.phase==="requesting";
 if(failedBeforeStart&&requestedSpeaker&&requestedVoice){
  sessionSystemVoice.add(requestedSpeaker);
  message+=" Next Play will try the device's System Mandarin voice.";
 }
 speechEvent("FAIL",token);
 // No AUDIO_ENDED, no learning credit, no automatic movement on failure.
 pause(message,true);
}
function clearHighlight(){try{document.querySelectorAll(".letter.active,.letter.word-active").forEach(e=>{e.classList.remove("active");e.classList.remove("word-active")})}catch{}}
function highlight(offset){if(!highlightEnabled)return;try{let cells=[...$("sentence").querySelectorAll(".letter")];for(const e of cells){e.classList.remove("active");e.classList.remove("word-active")}const hit=cells.find(e=>Number(e.dataset.offset)===offset)||cells.filter(e=>Number(e.dataset.offset)<=offset).at(-1);if(hit){for(const e of cells)if(e.dataset.wordStart===hit.dataset.wordStart)e.classList.add("word-active");hit.classList.add("active")}}catch{}}
function soundStatus(message){$("status").textContent=message}
// Keep the direct user-gesture speech request and audio-v2 property order.
// Only cancel a genuinely outstanding owned request; idle starts and
// confirmed completions must not incur an asynchronous cancellation race.
// No resume, volume assignment, engine flag inspection or timer before speak.
function playCurrent(){
 if(!running)return;
 cancelAudio();render();speechEvent("REQUEST");requestedSpeaker=null;requestedVoice=null;
 if(!synth||!window.SpeechSynthesisUtterance){failSpeech("Speech synthesis unavailable. Open in Safari with Mandarin voices.");return}
 const line=currentLine(),token=generation,speaker=phase==="example"||story[position].speaker==="N"?"B":story[position].speaker,v=sessionSystemVoice.has(speaker)?undefined:voiceFor(speaker);
 requestedSpeaker=speaker;requestedVoice=v;
 let u;try{
  u=new SpeechSynthesisUtterance(line.zh);
  if(v)u.voice=v;u.lang=v?v.lang:"zh-CN";u.rate=rate;u.pitch=speaker==="F"?.9:1.08;
 }catch{failSpeech("Cannot initialize Mandarin speech. Try the System Mandarin voice.");return}
 utterance=u;
 let hasBoundary=false,started=false,sawSpeaking=false,idlePolls=0;
 const offsets=line.tokens.filter(t=>!t.punct).flatMap(t=>[...t.word].map((_,i)=>t.start+i));
 const expected=Math.max(5000,2500+offsets.length*620/rate),startTimeout=8000,stallTimeout=Math.max(20000,offsets.length*1800/rate);
 let speechDeadline=0,requestAt=0,observation={activeRun:0,idleRun:0,observed:false,complete:false};
 const plausible=()=>performance.now()-requestAt>=Math.max(350,Math.min(1600,offsets.length*100/rate));
 const current=()=>token===generation&&running&&!awaitingAdvance;
 const finishUnconfirmed=()=>{
  if(!current()||started)return;
  speechEvent("UNCONFIRMED_END",token);paintSession();
  const base=readingBase();clearTimers();utterance=null;
  dispatch({type:"AUDIO_UNCONFIRMED"});clearHighlight();armClock(base,token,1,true);
 };
 const finishSpeech=()=>{
  if(!current())return;
  if(!started){
   observation=TutorMachine.speechObservation(observation,{kind:"end",plausible:plausible()});
   if(observation.complete){finishUnconfirmed();return}
   failSpeech("The browser ended audio too quickly without confirming a start. Press Play to retry.",token);return
  }
  speechEvent("END",token);paintSession();
  if(speechState.phase!=="finished"){failSpeech("The browser ended audio without confirming it started. Press Play to retry.",token);return}
  const base=readingBase();clearTimers();utterance=null;
  dispatch({type:"AUDIO_ENDED"});clearHighlight();armClock(base,token);
 };
 const markStarted=()=>{
  if(!current()||started)return;
  started=true;clearTimeout(watchdog);speechEvent("START",token);paintSession();
  speechDeadline=performance.now()+expected;soundStatus("Browser reports Mandarin speech started.");
  // A clock/animation is not required for the speech API to run.
  paintSpeechClock(speechDeadline,expected);
  try{if(highlightEnabled){const t0=performance.now(),approximate=()=>{try{if(current()&&!hasBoundary&&offsets.length)highlight(offsets[Math.min(offsets.length-1,Math.floor((performance.now()-t0)/(280/rate)))])}catch{}};approximate();ticker=setInterval(approximate,90)}}catch{}
  watchdog=setTimeout(()=>{if(current())failSpeech("Speech completion was not confirmed. Press Play to retry.",token)},stallTimeout);
 };
 u.onstart=markStarted;
 u.onboundary=e=>{if(!current()||!Number.isFinite(e.charIndex))return;markStarted();try{if(highlightEnabled&&e.charIndex>0){hasBoundary=true;clearInterval(ticker);highlight(e.charIndex)}}catch{}};
 u.onend=finishSpeech;
 u.onerror=e=>{if(current())failSpeech("Speech could not play ("+String(e.error||"unavailable")+"). Try the System Mandarin voice, or press Play to retry.",token)};
 // As in audio-v2, invoke speak immediately from the actual play action.
 // Missing per-utterance callbacks are a known platform failure mode.
 // A stable global activity cycle may recover reading, but it never
 // earns learning credit or claims confirmed audible speech.
 const monitor=()=>{if(!current())return;try{
  const speaking=synth.speaking,pending=synth.pending,paused=synth.paused;
  if(started){
   if(speaking===true&&paused!==true){sawSpeaking=true;idlePolls=0}
   else if(sawSpeaking&&speaking===false&&pending!==true&&paused!==true){if(++idlePolls>=2)finishSpeech()}
   else idlePolls=0;
   return;
  }
  const previouslyObserved=observation.observed;
  observation=TutorMachine.speechObservation(observation,{kind:"poll",speaking,pending,paused,plausible:plausible()});
  if(observation.observed&&!previouslyObserved){
   clearTimeout(watchdog);speechDeadline=performance.now()+expected;
   soundStatus("Browser voice activity detected; waiting for playback to finish.");
   $("speechLabel").textContent="Voice activity · not confirmed";
   watchdog=setTimeout(()=>{if(current()&&!started)failSpeech("Voice activity did not end. Press Play to retry.",token)},stallTimeout);
  }
  if(observation.complete)finishUnconfirmed();
 }catch{}};
 soundStatus("Preparing Mandarin speech · "+(v?v.name:"System Mandarin")+"…");
 requestAt=performance.now();
 try{synth.speak(u)}catch(e){failSpeech("Speech unavailable on this device. Try the System Mandarin voice.",token);return}
 if(!current())return;
 if(!started){
  speechDeadline=performance.now()+startTimeout;
  watchdog=setTimeout(()=>{if(current()&&!started)failSpeech("No Mandarin audio start within 8 seconds ("+(v?v.name:"System Mandarin")+"). Press Play to retry, or open the tutor in Safari.",token)},startTimeout);
 }
 paintSpeechClock(speechDeadline,started?expected:startTimeout);
 clockTicker=setInterval(()=>{if(current())paintSpeechClock(speechDeadline,started||observation.observed?expected:startTimeout,!started&&observation.observed)},100);
 speechMonitor=setInterval(monitor,250);
}
// Learning pyramid: teach words first, then phrases, then sentence patterns.
// Selected examples can introduce real prerequisites. Freeze their selection
// before traversing them, so unused candidate lines cannot expand the plan.
function candidates(key){return contextualCandidates(key)}
function supportKeys(line,key,localCoverage=covered){return unitKeys(line).filter(k=>k!==key&&statusOf(k)==="new"&&!localCoverage.includes(k))}
function makeExamples(key,localCoverage=covered){
 const primary=candidates(key),natural=primary.filter(l=>typeof l.en==="string"&&l.en.trim());
 if(skills.has(key)||natural.length===3)return natural.slice(0,3);
 return natural.slice().sort((a,b)=>supportKeys(a,key,localCoverage).length-supportKeys(b,key,localCoverage).length||a.zh.length-b.zh.length).slice(0,3)
}
function reviewExamples(key){return makeExamples(key,[])}
function planFor(keys){const rank={word:0,phrase:1,grammar:2};return TutorMachine.buildPlan(keys,statusOf,makeExamples,unitKeys,k=>rank[skillKind(k)])}
function planQueue(keys){return planFor(keys).queue}
// Single event dispatcher: the machine owns all navigation and playback state.
// Knowledge and audio are effects applied only after the pure transition.
function machineState(){return {position,phase,queue,plan,training,trainingExamples,exampleIndex,deferred,running,completed,manualReview,mode,heardMask,awaitingAdvance,reflecting,covered}}
function commitState(s){({position,phase,queue,plan,training,trainingExamples,exampleIndex,deferred,running,completed,manualReview,mode,heardMask,awaitingAdvance,reflecting,covered}=s)}
const machineContext={total:story.length,status:statusOf,examples:makeExamples,reviewExamples,planSentence:i=>planFor(unitKeys(story[i]))};
function activateLibrary(next,{deferCommit=false}={}){
 cancelWarmAudio();cancelAudio();
 library=next;activeLesson=LessonLibrary.select(lessonCatalog,next.lessonId);story=activeLesson.lines;chapters=activeLesson.chapters;machineContext.total=story.length;
 commitState(TutorMachine.hydrate(next.cursors[next.lessonId],story.length,k=>dictionary.has(k)).state);
 renderLessonHeader();$("mode").value=mode;
 if(!deferCommit){render();save();$("status").textContent="Text ready. Press play to continue.";}
}
function switchLesson(id){if(id===library.lessonId||!lessonCatalog.some(l=>l.id===id))return;closeConfirm();closeBackup();activateLibrary(LessonLibrary.switchTo(lessonCatalog,library,id,captureProgress()));}
$("lessonPicker").onchange=()=>switchLesson($("lessonPicker").value);
function dispatch(event){
 let result=TutorMachine.transition(machineState(),event,machineContext),reviewKey=null;
 for(;;){
  commitState(result.state);
  for(const effect of result.effects){
   if(effect.type==="INTRODUCED")introduced.add(effect.key);
   if(effect.type==="TAUGHT"&&statusOf(effect.key)==="new")memory.set(effect.key,"taught");
   if(effect.type==="CLEAR_MEMORY"){memory.clear();introduced.clear()}
   if(effect.type==="RESTORE_MEMORY"){const snapshot=effect.snapshot;memory=new Map(Object.entries(snapshot.memory));introduced.clear();for(const key of snapshot.introduced)introduced.add(key)}
   if(effect.type==="RESET_UNIT"){memory.set(effect.key,"new");introduced.delete(effect.key)}
   if(effect.type==="SET_STATUS")memory.set(effect.key,effect.status)
   if(effect.type==="REVIEW_NOTICE")reviewKey=effect.key;
  }
  if(phase!=="select")break;
  result=TutorMachine.transition(machineState(),{type:"SELECT"},machineContext);
 }
 if(result.audio==="play"){cancelWarmAudio();if(event.type!=="AUTO_ADVANCE")prepareAudioSession();playCurrent();}
 else if(result.audio==="stop"){cancelWarmAudio();cancelAudio(event.speechFailure===true);render();$("status").textContent=phase==="example"?"Example ready. Press play to listen.":"Ready. Press play to continue."}
 else if(result.render)render();
 const saveConfirmed=save();$("mode").value=mode;
 if(result.notice==="review-complete")$("status").textContent="Review complete · "+skillLabel(reviewKey)+(completed?". The story remains complete.":". Resume the conversation when ready.");
 if(result.notice==="review-incomplete")$("status").textContent="Review incomplete. Unheard examples remain; the unit stays new.";
 if(result.notice==="return-story")$("status").textContent="Returned to the conversation. Press play when ready.";
 if(result.notice==="story-complete")$("status").textContent=saveConfirmed?"Lesson complete. Your learning memory has been saved.":"Lesson complete. Progress is in memory but saving could not be confirmed; export a backup.";
 if(result.notice==="reset-all")$("status").textContent="Entire course reset. All units have their initial learning status.";
 if(result.notice==="reset-text")$("status").textContent="Current text reset. Other text positions are unchanged.";
 if(result.notice==="restored-progress")$("status").textContent="Learning progress restored. Press play when ready.";
}
$("play").onclick=()=>dispatch({type:"TOGGLE"});
$("back").onclick=()=>dispatch({type:"PREVIOUS"});$("next").onclick=()=>dispatch({type:"NEXT"});$("repeat").onclick=()=>dispatch({type:"REPEAT"});
if($("exitPractice"))$("exitPractice").onclick=()=>dispatch({type:"EXIT_PRACTICE"});$("jump").onchange=()=>dispatch({type:"JUMP",position:Number($("jump").value)});$("mode").onchange=()=>dispatch({type:"MODE",mode:$("mode").value});
$("speed").oninput=()=>{rate=Number($("speed").value);$("speedValue").textContent=rate.toFixed(2)+"×";save()};$("speed").onchange=()=>{if(running)dispatch({type:"REPEAT"})};$("normal").onclick=()=>{rate=1;$("speed").value=1;$("speedValue").textContent="1.00×";save();if(running)dispatch({type:"REPEAT"})};
// Review is scoped to one learning unit. Full-course deletion is a separate,
 // explicit in-page confirmation (no native confirm dialog required).
function clearNotice(){const el=$("vocabNotice");el.hidden=true;el.textContent=""}
function notice(text){const el=$("vocabNotice");el.hidden=false;el.textContent=text}
function openDialog(el){if(el.open)return;if(typeof el.showModal==="function"){try{el.showModal();return}catch{}}el.setAttribute("open","");}
function closeDialog(el){if(!el.open)return;if(typeof el.close==="function"){try{el.close();return}catch{}}el.removeAttribute("open");}
let pendingReset=null;
const textUnits=lesson=>new Set(lesson.lines.flatMap(unitKeys));
function closeConfirm(){pendingReset=null;closeDialog($("resetDialog"))}
function paintResetConfirmation(){
 const scoped=pendingReset?.scope==="text";
 $("resetTitle").textContent=scoped?"Reset this text?":"Reset all learning?";
 $("confirmReset").textContent=scoped?"Reset this text":"Reset all progress";
 $("preserveSharedRow").hidden=!scoped;
 if(scoped){
  const scope=LessonLibrary.resetTextScope(lessonCatalog,activeLesson.id,textUnits,$("preserveShared").checked);
  const affected=[...memory.keys()].filter(k=>scope.has(k)).length;
  const shared=textUnits(activeLesson).size-LessonLibrary.resetTextScope(lessonCatalog,activeLesson.id,textUnits,true).size;
  $("resetDetails").textContent=activeLesson.title+" · Clear "+affected+" saved knowledge entries for the selected text.";
  $("resetConsequences").textContent="Only this text returns to sentence one. Units not in this text stay saved. "+($("preserveShared").checked?"Shared units stay saved.":"Shared units ("+shared+" in this text) return to their initial status in every text.")+" Voice and speed stay the same. You can undo this reset.";
 }else{
  $("resetDetails").textContent="Clear all learned words, phrases, grammar patterns and knowledge overrides ("+memory.size+" saved entries).";
  $("resetConsequences").textContent="All texts return to sentence one with the initial beginner vocabulary. Voice and speed preferences stay the same. You can undo this reset.";
 }
}
function openReset(scope="all"){
 if(running)pause();
 closeDialog($("vocabDialog"));
 pendingReset={scope:scope==="text"?"text":"all",lessonId:activeLesson.id};
 $("preserveShared").checked=false;
 paintResetConfirmation();openDialog($("resetDialog"));
}
function resetCourse(){
 if(!$("resetDialog").open||!pendingReset)return;
 const request=pendingReset,current=captureProgress();
 if(request.scope==="text"){
  if(request.lessonId!==activeLesson.id){closeConfirm();return}
  const next=LessonLibrary.resetText(lessonCatalog,current,textUnits,$("preserveShared").checked);
  const changed=JSON.stringify(current.cursors)!==JSON.stringify(next.cursors)||Object.keys(current.memory).length!==Object.keys(next.memory).length||current.introduced.length!==next.introduced.length;
  if(changed)progressHistory=TutorMachine.checkpoint(progressHistory,current);
  closeConfirm();library=LessonLibrary.normalize(lessonCatalog,next);
  dispatch({type:"RESET_TEXT",snapshot:next});progressNotice(changed?"Current text reset. Undo reset restores its previous learning.":"This text is already at its initial learning state.");
 }else{
  if(Object.values(current.cursors).some(c=>c.position!==0||c.completed||c.mode!=="tutor")||Object.keys(current.memory).length||current.introduced.length)progressHistory=TutorMachine.checkpoint(progressHistory,current);
  closeConfirm();library=LessonLibrary.reset(lessonCatalog,library);dispatch({type:"RESET_ALL"});progressNotice(progressHistory.undo.length?"Progress reset. Undo reset restores your previous progress.":"Progress is already at the beginning.");
 }
}
function moveResetHistory(direction){
 const result=TutorMachine.travel(progressHistory,captureProgress(),direction);
 if(!result)return;
 progressHistory=result.history;
 closeConfirm();closeBackup();closeDialog($("vocabDialog"));
 activateLibrary(LessonLibrary.normalize(lessonCatalog,result.snapshot),{deferCommit:true});dispatch({type:"RESTORE_PROGRESS",snapshot:result.snapshot});
 progressNotice(direction==="undo"?"Reset undone. Previous learning progress restored.":"Reset reapplied. Progress from the other state restored.");
}
// Backup is a learning snapshot, not a second source of live state.
let pendingBackup=null,backupReadGeneration=0,backupExportGeneration=0;
const encodeMemory=()=>LessonLibrary.encodeBackup(lessonCatalog,captureProgress(),k=>dictionary.has(k));
function closeBackup(){backupReadGeneration++;backupExportGeneration++;pendingBackup=null;closeDialog($("backupDialog"))}
function openBackup(){
 if(running)pause();
 closeConfirm();closeDialog($("vocabDialog"));
 backupReadGeneration++;backupExportGeneration++;pendingBackup=null;
 $("memoryFile").value="";$("importMemoryJSON").value="";$("exportMemoryJSON").value="";$("exportMemoryJSON").hidden=true;
 $("backupStatus").textContent="";$("exportStatus").textContent="";$("restoreMemory").disabled=true;
 $("shareMemory").hidden=typeof window.navigator?.share!=="function"||typeof File!=="function";
 openDialog($("backupDialog"));
}
function prepareBackup(raw){
 pendingBackup=null;$("restoreMemory").disabled=true;
 if(!raw.trim()){$("backupStatus").textContent="";return}
 try{
  const snapshot=LessonLibrary.decodeBackup(lessonCatalog,raw,k=>dictionary.has(k));
  pendingBackup={snapshot,raw};$("restoreMemory").disabled=false;
  $("backupStatus").textContent="Ready to restore "+Object.keys(snapshot.memory).length+" saved knowledge entries and all text positions. Your current progress will be replaced.";
 }catch(e){$("backupStatus").textContent=e.message}
}
function restoreBackup(){
 if(!$("backupDialog").open||!pendingBackup||$("importMemoryJSON").value!==pendingBackup.raw)return;
 const snapshot=pendingBackup.snapshot,current=captureProgress();
 const changed=encodeMemory()!==LessonLibrary.encodeBackup(lessonCatalog,snapshot,k=>dictionary.has(k));
 if(changed)progressHistory=TutorMachine.checkpoint(progressHistory,current);
 closeBackup();
 if(changed){activateLibrary(LessonLibrary.normalize(lessonCatalog,snapshot),{deferCommit:true});dispatch({type:"RESTORE_PROGRESS",snapshot});}
 progressNotice(changed?"Learning memory restored. Undo reset restores your previous progress.":"This backup already matches your current progress.");
}
$("openBackup").onclick=openBackup;$("backupFromMemory").onclick=openBackup;$("closeBackup").onclick=closeBackup;
// Export is read-only. Browser download requests can be silently ignored;
// always expose the same snapshot and never claim the browser saved a file.
function exposeMemoryJSON(select=false){
 const box=$("exportMemoryJSON");box.value=encodeMemory();box.hidden=false;
 if(select){box.focus?.();box.select?.();box.setSelectionRange?.(0,box.value.length)}
 return box.value;
}
function exportNotice(token,message){
 if(token===backupExportGeneration&&$("backupDialog").open)$("exportStatus").textContent=message;
}
const backupFileName="learning-memory.json",backupMime="application/json";
$("showMemoryJSON").onclick=()=>{
 const token=++backupExportGeneration;
 try{exposeMemoryJSON(true);exportNotice(token,"JSON ready. Copy it or save it as learning-memory.json.")}
 catch(e){exportNotice(token,"Could not prepare the backup: "+e.message)}
};
$("downloadMemory").onclick=()=>{
 const token=++backupExportGeneration;
 let url=null,link=null;
 try{
  const text=exposeMemoryJSON();
  url=URL.createObjectURL(new Blob([text],{type:backupMime}));link=document.createElement("a");
  link.href=url;link.download=backupFileName;document.body.append(link);link.click();
  exportNotice(token,"Download requested. If no file appears, use Save / Share JSON (if available) or Copy JSON.");
 }catch(e){exportNotice(token,"Download unavailable here. Use Save / Share JSON (if available) or Copy JSON instead.")}
 finally{if(link)link.remove?.();if(url){const clean=url;setTimeout(()=>URL.revokeObjectURL(clean),60000)}}
};
$("shareMemory").onclick=async()=>{
 const token=++backupExportGeneration;
 try{
  const text=exposeMemoryJSON(),file=new File([text],backupFileName,{type:backupMime}),nav=window.navigator;
  const data={files:[file]};
  if(typeof nav?.share!=="function"||(typeof nav.canShare==="function"&&!nav.canShare(data)))throw Error("File sharing unavailable");
  exportNotice(token,"Opening share options. Choose Save to Files to keep the JSON.");
  await nav.share(data);
  exportNotice(token,"Share options completed. Check the destination you selected.");
 }catch(e){exportNotice(token,e?.name==="AbortError"?"Sharing canceled. Your backup JSON is still available below.":"File sharing unavailable here. Try Download JSON or Copy JSON.")}
};
$("copyMemoryJSON").onclick=async()=>{
 const token=++backupExportGeneration;
 try{
  const text=exposeMemoryJSON(),clipboard=window.navigator?.clipboard;
  if(typeof clipboard?.writeText!=="function")throw Error("Clipboard unavailable");
  await clipboard.writeText(text);exportNotice(token,"Backup JSON copied. Paste it into a private file.");
 }catch(e){
  if(token===backupExportGeneration&&$("backupDialog").open){
   try{exposeMemoryJSON(true)}catch{}
   exportNotice(token,"Automatic copying unavailable. Touch and hold the JSON, choose Select All, then Copy.");
  }
 }
};
$("importMemoryJSON").oninput=()=>{backupReadGeneration++;prepareBackup($("importMemoryJSON").value)};
$("memoryFile").onchange=async()=>{
 const token=++backupReadGeneration,file=$("memoryFile").files?.[0];pendingBackup=null;$("restoreMemory").disabled=true;
 if(!file)return;
 try{if(file.size>2000000)throw Error("Backup file is too large.");const raw=await file.text();if(token!==backupReadGeneration||!$("backupDialog").open)return;$("importMemoryJSON").value=raw;prepareBackup(raw)}
 catch(e){if(token===backupReadGeneration&&$("backupDialog").open)$("backupStatus").textContent=e.message}
};
$("restoreMemory").onclick=restoreBackup;
const VOCAB_PAGE_SIZE=5;
let vocabPage=0,vocabPageCount=1;
const searchText=value=>String(value??"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[\s·…]+/g,"");
function resetVocabFilters(){selectedUnit=null;vocabPage=0;$("search").value="";$("filter").value="all";$("kindFilter").value="all";$("sentenceOnly").checked=false}
function focusUnit(word){selectedUnit=word;vocabPage=0;$("search").value=skillLabel(word);$("filter").value="all";$("kindFilter").value=skillKind(word);$("sentenceOnly").checked=false}
function discardCurrentTraining(){dispatch({type:"DISCARD"})}
function resetUnit(word){if(!dictionary.has(word)||!TutorMachine.rowActions(statusOf(word)).reset)return;dispatch({type:"RESET_UNIT",key:word});focusUnit(word);renderVocab();notice(skillLabel(word)+" is reset to New / review. Its English meaning will appear again. Other units are unchanged.")}
function startUnitReview(word){if(!dictionary.has(word)||!TutorMachine.rowActions(statusOf(word)).practice)return;closeDialog($("vocabDialog"));dispatch({type:"START_REVIEW",key:word})}
function openVocab(word=""){if(running)pause();clearNotice();closeConfirm();resetVocabFilters();if(word&&dictionary.has(word))focusUnit(word);renderVocab();openDialog($("vocabDialog"))}
function renderVocab(){
 const list=$("vocabList"),query=searchText($("search").value.trim()),filter=$("filter").value,kindFilter=$("kindFilter").value,scope=$("sentenceOnly").checked;
 const scopeKeys=scope?new Set(unitKeys(manualReview&&phase==="example"?currentLine():story[position])):null;
 const filtered=!!query||filter!=="all"||kindFilter!=="all"||scope;
 $("clearFilters").hidden=!filtered;
 let entries=[...dictionary].filter(([word,py])=>{
  if(scopeKeys&&!scopeKeys.has(word))return false;
  if(filter!=="all"&&filter!==statusOf(word))return false;
  if(kindFilter!=="all"&&kindFilter!==skillKind(word))return false;
  return !query||[skillLabel(word),py,glosses.get(word)].some(value=>searchText(value).includes(query));
 }).sort((a,b)=>Number(b[0]===selectedUnit)-Number(a[0]===selectedUnit)||Number(statusOf(b[0])==="new")-Number(statusOf(a[0])==="new")||skillLabel(a[0]).localeCompare(skillLabel(b[0]),"zh-CN"));
 const total=entries.length;vocabPageCount=Math.max(1,Math.ceil(total/VOCAB_PAGE_SIZE));vocabPage=Math.max(0,Math.min(vocabPage,vocabPageCount-1));
 const start=vocabPage*VOCAB_PAGE_SIZE,end=Math.min(start+VOCAB_PAGE_SIZE,total);
 $("vocabResultCount").textContent=total?String(start+1)+"–"+end+" of "+total:"0 results";
 $("vocabPrev").disabled=vocabPage===0;$("vocabNext").disabled=vocabPage>=vocabPageCount-1;
 const pageSelect=$("vocabPageSelect");pageSelect.replaceChildren();for(let i=0;i<vocabPageCount;i++)pageSelect.append(new Option("Page "+(i+1)+" of "+vocabPageCount,String(i)));pageSelect.value=String(vocabPage);pageSelect.disabled=vocabPageCount===1;
 list.replaceChildren();list.scrollTop=0;
 for(const [word,py] of entries.slice(start,end)){const state=statusOf(word);
const row=document.createElement("div");row.className="vocab-row"+(word===selectedUnit?" selected-vocab":"");row.dataset.unit=word;const label=document.createElement("div"),z=document.createElement("strong"),p=document.createElement("small");z.textContent=skillLabel(word);p.textContent=py+" · "+(skillKind(word)==="grammar"?"Sentence pattern":skillKind(word)==="phrase"?"Phrase":"Word");label.append(z,p);const gloss=document.createElement("small");gloss.className="vocab-gloss";gloss.textContent=glosses.get(word)||"";gloss.title=gloss.textContent;if(gloss.textContent)label.append(gloss);
const select=document.createElement("select");select.setAttribute("aria-label","Knowledge status for "+skillLabel(word));for(const [v,n] of Object.entries(statusName))select.append(new Option(n,v));select.value=state;
select.onchange=()=>{if(select.value==="new"){resetUnit(word);return}dispatch({type:"SET_STATUS",key:word,status:select.value});renderVocab();notice(skillLabel(word)+" is now "+statusName[statusOf(word)].toLowerCase()+".")};
const actions=document.createElement("div");actions.className="unit-actions";
const available=TutorMachine.rowActions(state);if(available.reset){const reset=document.createElement("button");reset.type="button";reset.className="secondary unit-reset";reset.textContent="Reset learning";reset.setAttribute("aria-label","Reset learning for "+skillLabel(word));reset.onclick=()=>resetUnit(word);actions.append(reset)}
if(available.practice){const practice=document.createElement("button");practice.type="button";practice.className="secondary unit-practice";practice.textContent="Practice now";practice.setAttribute("aria-label","Practice "+skillLabel(word)+" now");practice.onclick=()=>startUnitReview(word);actions.append(practice)}
row.append(label,select,actions);list.append(row)}
if(!list.children.length){const p=document.createElement("p");p.className="hint";p.textContent="No matching vocabulary.";list.append(p)}}
$("openVocab").onclick=()=>openVocab();$("targetIntro").onclick=()=>{if(training)openVocab(training)};$("closeVocab").onclick=()=>closeDialog($("vocabDialog"));
for(const [id,event] of [["search","oninput"],["filter","onchange"],["kindFilter","onchange"],["sentenceOnly","onchange"]])$(id)[event]=()=>{selectedUnit=null;vocabPage=0;clearNotice();closeConfirm();renderVocab()};
$("clearFilters").onclick=()=>{resetVocabFilters();clearNotice();renderVocab()};
function goVocabPage(index){if(!Number.isInteger(index)||index<0||index>=vocabPageCount)return;vocabPage=index;clearNotice();renderVocab()}
$("vocabPrev").onclick=()=>goVocabPage(vocabPage-1);$("vocabNext").onclick=()=>goVocabPage(vocabPage+1);$("vocabPageSelect").onchange=()=>goVocabPage(Number($("vocabPageSelect").value));
$("reset").onclick=()=>openReset("all");$("resetProgress").onclick=()=>openReset("all");
$("resetText").onclick=()=>openReset("text");$("resetTextLibrary").onclick=()=>openReset("text");
$("preserveShared").onchange=()=>{if(pendingReset?.scope==="text")paintResetConfirmation()};
$("cancelReset").onclick=closeConfirm;
$("confirmReset").onclick=resetCourse;
$("undoReset").onclick=()=>moveResetHistory("undo");$("redoReset").onclick=()=>moveResetHistory("redo");
$("cardSpeed").oninput=()=>{cardSpeed=Math.max(0,Math.min(100,Number($("cardSpeed").value)));$("cardSpeedValue").textContent=cardSpeed+"%";save();if(clockRun&&running&&awaitingAdvance){const fraction=Number.isFinite(clockRun.duration)?Math.max(0,Math.min(1,(clockRun.deadline-performance.now())/clockRun.duration)):clockRun.fraction;armClock(clockRun.base,clockRun.token,fraction,clockRun.unconfirmed)}};
const highlightToggle=$("highlightToggle");if(highlightToggle){highlightToggle.checked=highlightEnabled;highlightToggle.onchange=()=>{highlightEnabled=highlightToggle.checked;if(!highlightEnabled){clearInterval(ticker);clearHighlight()}save()}}

window.addEventListener("pagehide",()=>{cancelWarmAudio();if(running)dispatch({type:"PAUSE"});else cancelAudio();save()});
window.addEventListener("pageshow",e=>{paintSession();if(e.persisted&&running)pause("Playback paused while away. Press play to resume.")});
// Startup commit: do not leave a blank lesson or enable a destructive button
// until the actual render and all handler registration have succeeded.
TutorMachine.assert(machineState(),story.length);
render();
if(!$("sentence").children.length)throw Error("Startup card missing");
for(const id of ["openVocab","mode","lessonPicker","resetProgress","resetText","openBackup","jump","play","normal","speed","cardSpeed","highlightToggle","alternateVoice","narratorVoice"])$(id).disabled=false;
updateResetButtons();
$("bootNotice").hidden=true;
$("appReady").textContent="Ready";
initVoices();
$("wakeAudio").onclick=wakeOutput;initMediaSession();
