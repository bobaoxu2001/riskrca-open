import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readReport} from '../exchange/peer.mjs';
import {makeReport} from '../publisher/site-actions.js';
import {verifyClaim,parseClaim} from '../exchange/validator.mjs';
test('the browser verifies exactly the same code people can install',async()=>{
 const file=async path=>readFile(new URL('../'+path,import.meta.url),'utf8');
 assert.equal(await file('reviewer/claim.mjs'),await file('exchange/validator.mjs'));
});
test('no origin override, silent consent or out-of-range report',async()=>{
 const args={sample:17,mode:'proposal',consent:true};
 for(const bad of [{publisher:'other'},{sample:-1},{sample:1.2},{sample:10000},{consent:false},{consent:1},{mode:'bad'}])
   await assert.rejects(readReport({...args,...bad}),/Unknown publisher|approve the read/);
});
test('all published synthetic variants keep counts fixed and isolate a wrong target',()=>{
 for(let i=1;i<=9999;i++){
   const a=makeReport(i,'proposal'), b=makeReport(i,'checked');
   const rejected=verifyClaim(parseClaim(JSON.stringify(a)),{requireV2:true});
   assert.equal(rejected.arithmeticOK,true);
   assert.deepEqual(rejected.checks.filter(c=>!c.pass).map(c=>c.id),['targets']);
   assert.deepEqual({...a,claim:rejected.correction},b);
   assert.equal(verifyClaim(b,{requireV2:true}).ok,true);
 }
});
