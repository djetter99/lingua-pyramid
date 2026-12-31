const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),dist=path.join(root,'dist');
const bundle=['corpus.js','lesson-library.js','state-machine.js','tutor.js'].map(f=>fs.readFileSync(path.join(dist,f),'utf8')).join('');
assert.ok(!/<\/script\b/i.test(bundle),'Inline bundle would terminate the script');
const template=fs.readFileSync(path.join(root,'src/index.template.html'),'utf8');
assert.equal(template.split('<!-- APP_BUNDLE -->').length,2);
// Inline primary is atomic with HTML. Deferred external backup also works
// on origins enforcing CSP against inline scripts. The guard prevents a
// second initialization (or duplicate speech/handlers) on normal loads.
const output=template.replace('<!-- APP_BUNDLE -->',()=>'<script id="tutorBundle">'+bundle+'</script><script src="app.js" defer></script>');
const backup='if(document.getElementById("appReady").textContent!=="Ready"){\n'+bundle+'\n}\n';
for(const [file,content] of [['index.html',output],['app.js',backup]]){
 const filePath=path.join(dist,file);
 if(process.argv.includes('--check'))assert.equal(fs.readFileSync(filePath,'utf8'),content,file+' is out of date');else fs.writeFileSync(filePath,content);
}
