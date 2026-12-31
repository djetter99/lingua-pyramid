// Browser release smoke test. Run in a browser-enabled test environment with
// Playwright's Chromium and WebKit installed. Uses the checked-in artifact
// by default; TUTOR_TEST_URL can point at an authorized QA deployment.
// Native speech playback is not asserted: the app uses the device voice.
const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),path=require('node:path');
const url=process.env.TUTOR_TEST_URL||pathToFileURL(path.join(__dirname,'../dist/index.html')).href;
(async()=>{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try{
   for(const saved of [null,{position:12,memory:{"报道":"known"},introduced:[],rate:1.1,cardSpeed:65}]){
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    if(saved)await context.addInitScript(s=>localStorage.setItem('lingua-pyramid-tutor-v1',JSON.stringify(s)),saved);
    const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);await page.waitForFunction(()=>document.getElementById('appReady')?.textContent==='Ready');
    // Portrait regression: library must occupy the full controls row, with
    // a separate playback row, at common iPhone widths.
    for(const width of [320,375,390,430]){
     await page.setViewportSize({width,height:844});
     for(const id of ["venezuela-news","venezuela-news-advanced"]){
      await page.locator('#lessonPicker').selectOption(id);
      const layout=await page.evaluate(()=>{
       const b=id=>document.getElementById(id).getBoundingClientRect();
       const picker=b('lessonPicker'),mode=b('mode'),parent=document.querySelector('.lesson-head .mode').getBoundingClientRect();
       return {picker:picker.width,parent:parent.width,height:picker.height,below:mode.top>=picker.bottom,pickerRight:picker.right,viewport:innerWidth};
      });
      assert.ok(layout.picker>=layout.parent-2 && layout.height>=44 && layout.below && layout.pickerRight<=layout.viewport,JSON.stringify({width,id,layout}));
     }
     await page.locator('#lessonPicker').selectOption('venezuela-news');
    }
    await page.setViewportSize({width:390,height:844});
    const card=async()=>{
     assert.ok(await page.locator('#sentence .letter').first().isVisible());
     assert.ok(await page.locator('#sentence .py').first().isVisible());
     assert.ok(await page.locator('#sentence .letter').first().innerText());
     assert.ok(await page.locator('#sentence .py').first().innerText());
    };
    await card();assert.equal(await page.locator('#sentenceCount').innerText(),'Sentence '+(saved?13:1)+' of 14');
    assert.equal(await page.locator('#resetProgress').isEnabled(),true);
    assert.equal(await page.locator('#resetDialog').isVisible(),false);
    await page.locator('#resetProgress').click();assert.equal(await page.locator('#resetDialog').isVisible(),true);
    await page.locator('#cancelReset').click();assert.equal(await page.locator('#resetDialog').isVisible(),false);
    await page.locator('#resetProgress').click();await page.locator('#confirmReset').click();
    assert.equal(await page.locator('#sentenceCount').innerText(),'Sentence 1 of 14');await card();
    if(saved){await page.locator('#undoReset').click();assert.equal(await page.locator('#sentenceCount').innerText(),'Sentence 13 of 14');await card();await page.locator('#redoReset').click()}
    assert.equal(await page.locator('#pyramidProgress').isVisible(),false);await page.locator('#next').click();assert.match(await page.locator('#phase').innerText(),/Example 1 of 3/);assert.match(await page.locator('#pyramidProgress').innerText(),/^Unit 1\/\d+$/);assert.equal(await page.locator('#exampleProgress').innerText(),'Example 1/3');await card();
    assert.equal(await page.locator('#exampleMeaning').isVisible(),true);
    await page.locator('#next').click();assert.match(await page.locator('#phase').innerText(),/Example 2 of 3/);await card();
    assert.deepEqual(errors,[]);await context.close();
   }
   // Real DOM/CSS interaction with controllable browser speech events
   // (not a claim that physical speakers emitted sound).
   const audio=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'no-preference'});
   await audio.addInitScript(()=>{
    const stub={speaking:false,pending:false,paused:false,getVoices:()=>[],cancel(){this.speaking=false},speak(u){window.__testUtterance=u}};
    Object.defineProperty(window,'speechSynthesis',{value:stub,configurable:true});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text}},configurable:true});
   });
   const ap=await audio.newPage();await ap.goto(url);await ap.waitForFunction(()=>document.getElementById('appReady')?.textContent==='Ready');
   await ap.locator('#play').click();assert.equal(await ap.locator('#speechState').getAttribute('data-state'),'requesting');
   const wave=ap.locator('.speech-wave i').first();assert.equal(await wave.evaluate(e=>getComputedStyle(e).animationName),'none');
   await ap.evaluate(()=>window.__testUtterance.onstart());
   assert.equal(await ap.locator('#speechState').getAttribute('data-state'),'speaking');
   assert.equal(await wave.evaluate(e=>getComputedStyle(e).animationName),'voice-wave');
   await ap.evaluate(()=>window.__testUtterance.onend());assert.equal(await ap.locator('#speechState').isVisible(),false);
   await ap.locator('#play').click();await ap.locator('#repeat').click();
   await ap.evaluate(()=>window.__testUtterance.onend());assert.equal(await ap.locator('#speechState').getAttribute('data-state'),'failed');
   assert.equal(await ap.locator('#sentenceCount').innerText(),'Sentence 1 of 14');assert.equal(await ap.locator('#readingClock').isVisible(),false);
   await audio.close();
   const cold=await browser.newContext({javaScriptEnabled:false});const p=await cold.newPage();await p.goto(url);
   assert.equal(await p.locator('#sentence .static-preview').isVisible(),true);assert.equal(await p.locator('#resetProgress').isDisabled(),true);assert.equal(await p.locator('#bootNotice').isVisible(),true);await cold.close();
   console.log(engine.name()+': small-screen fresh/resume/reset/undo/redo/next/pinyin and script-disabled fallback passed.');
  }finally{await browser.close()}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
