import test from 'node:test';
import assert from 'node:assert/strict';
import {routingReport} from '../trial/report.mjs';
import {plan,schema} from '../trial/design.mjs';
test('paired summary uses report denominators and omits individual details',()=>{
 const rows=[0,73,174].map((seed,i)=>({schema,seed,session:String(i).repeat(32),role:'analytics',
  answers:plan(seed).map(({card,assisted})=>({choice:assisted?card.answer:0,ms:112+i+(assisted?[1000,3000,2000][i]:0)}))}));
 const result=routingReport(rows);
 assert.match(result,/Wrong reports accepted \| 6\/6 \| 0\/6/);
 assert.match(result,/Consistent but wrong reports accepted \| 3\/3 \| 0\/3/);
 assert.match(result,/Correct decisions \| 6\/15 \| 15\/15/);
 assert.match(result,/was 10.00 seconds/);
 assert.doesNotMatch(result,/analytics|[0-9a-f]{32}|seed|session/);
 assert.throws(()=>routingReport([]));
 assert.throws(()=>routingReport([...rows,rows[0]]));
 assert.throws(()=>routingReport([...rows,{...rows[1],session:'e'.repeat(32)}]));
});
