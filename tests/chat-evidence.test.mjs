import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readMarker} from '../chat-evidence.mjs';

const origin='https://example.org';
const receipt={action:origin+'/riskrca#inspect_case',requestId:'27ccdb05-ad64-4361-b772-691ed293d599:0',status:'succeeded',
  result:{ok:true,id:'mix',threshold:2.5,title:'Traffic mix'}};
const event={kind:'tool',phase:'end',status:'ok',tool:'website_inspect_case',resultPreview:JSON.stringify(receipt)};
test('only local successful reads on public examples count towards the chat evidence hint',()=>{
  assert.deepEqual(readMarker(event,origin),{caseKey:'mix at 2.5 pp',read:'counts'});
  assert.equal(readMarker(event,origin+'.invalid'),undefined);
  for(const changes of [{kind:'agent_result'},{phase:'start'},{tool:'website_open_case'},{status:'error'},
      {resultPreview:event.resultPreview.slice(0,100)},{resultPreview:undefined}]){
    assert.equal(readMarker({...event,...changes},origin),undefined);
  }
  for(const change of [{ok:false},{id:'custom'},{threshold:-1},{threshold:20},{threshold:null}]){
    const resultPreview=JSON.stringify({...receipt,result:{...receipt.result,...change}});
    assert.equal(readMarker({...event,resultPreview},origin),undefined);
  }
});
