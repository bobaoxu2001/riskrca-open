import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeClaim} from '../adopt/connector.mjs';
import {verifyClaim} from '../reviewer/claim.mjs';
test('external adapter works without importing any part of the verifier',()=>{
 for(const scale of [1,3,7]){
  const queues=[[8000,960,1200],[2000,160,360]].map(row=>row.map(i=>i*scale));
  const first=verifyClaim(makeClaim({queues,assigned:1}));
  assert(first.arithmeticOK);
  assert.deepEqual(first.checks.filter(c=>!c.pass).map(c=>c.id),['targets','statuses']);
  assert(verifyClaim(makeClaim({queues,assigned:2})).ok);
  assert(verifyClaim(makeClaim({queues:[...queues].reverse(),assigned:1})).ok);
 }
 assert.throws(()=>makeClaim({queues:[[100,101,99],[500,60,75]],assigned:2}));
 assert.throws(()=>makeClaim({queues:[[100,21,99],[500,60,75]],assigned:0}));
});

test('sparse arrays cannot create empty rows or non-finite rates',()=>{
 for(const queues of [new Array(2),[[500,0,,],[500,2,5]]])
  assert.throws(()=>makeClaim({queues,assigned:1}));
 const close=makeClaim({queues:[[1e9,100000000,180000000],[1e9,100000000,99999999]],assigned:1});
 assert.equal(close.claim.delta,3.99999995);
 assert.equal(verifyClaim(close).computed.material,false);
});
