// Fail-closed release gate. Install the pinned Quint tool with npm ci --prefix formal.
// The toolchain is build/CI-only; it never executes in a user's browser.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..'),q=process.env.QUINT_BIN||path.join(root,'formal','node_modules','.bin','quint');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'lingua-quint-'));
function call(cmd,args){const r=cp.spawnSync(cmd,args,{cwd:temp,stdio:'inherit',env:process.env});if(r.error)throw r.error;if(r.status!==0)throw Error(cmd+' '+args.join(' ')+' failed: '+r.status)}
const gates=[
 ['navigation','valid,enabledProgress'],
 ['navigation','valid',['--step=uninterrupted','--temporal=autoCompletion']],
 ['persistence','completeSnapshot,truthfulConfirmation,rejectedWritePreservesDisk,reloadUsesDisk'],
 ['library','scopedNoninterference,preservesShared,fullReset,undoExact,redoExact'],
 ['exportBackup','readOnly,fallbackVisible,pendingInDialog'],
 ['speech','startEvidence,weakNeverConfirmed,tokenBounds,staleIsolation'],
 ['dependencies','exactClosure,onlyNew,closed,containsDirect,minimal']
];
try{
 for(const [module,properties,extra=[]] of gates){
  console.log('\n=== Quint/TLC '+module+' '+extra.join(' ')+' ===');
  call(q,['verify',path.join(root,'formal',module+'.qnt'),'--backend=tlc','--invariant='+properties,...extra]);
 }
 call(q,['run',path.join(root,'formal/navigation.qnt'),'--backend=typescript','--invariant=valid','--max-samples=100','--n-traces=100','--max-steps=40','--out-itf='+path.join(temp,'nav-{seq}.json'),'--verbosity=1']);
 call(process.execPath,[path.join(root,'tests/quint-trace-check.cjs'),temp]);
 console.log('All formal gates and trace conformance passed.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
