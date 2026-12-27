import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readMarker} from '../chat-evidence.mjs';
import {registerWebMCP} from '../protocol-webmcp.mjs';
import {publicIds} from '../protocol-actions.mjs';
import {ActionRegistry} from '../runtime/actions.js';
import {registerActions} from '../site-actions.js';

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

test('receipt scope must exactly match the loaded local network folder',async()=>{
  const base=origin+'/demos/claims/';
  const actions=new ActionRegistry();
  const scope={base,network:'riskrca'};
  registerActions({register: action=>actions.register(scope,action)});
  const tool=actions.catalog(scope).find(a=>a.name==='inspect_case');
  const plan=actions.prepare({kind:'action',action:tool.ref,arguments:{id:'public',threshold:3.5}});
  const [result]=await actions.execute(plan,async()=>true,crypto.randomUUID());
  const scoped={...event,resultPreview:JSON.stringify(result).slice(0,240)};
  for(const folder of [base,base.slice(0,-1)]){
    assert.deepEqual(readMarker(scoped,folder,origin),{caseKey:'public at 3.5 pp',read:'counts'});
    assert.equal(readMarker(event,folder,origin),undefined);
  }
  for(const folder of [origin,base+'more',base+'?x=1',base+'#claims','not a URL',undefined]){
    assert.equal(readMarker(scoped,folder,origin),undefined);
  }
  // A different origin cannot attest to reads even if its receipt and base agree.
  assert.equal(readMarker(scoped,base,'https://other.example'),undefined);
  assert.equal(readMarker({...scoped,resultPreview:scoped.resultPreview.slice(0,90)},base,origin),undefined);
});

test('WebMCP validation tells callers about every supported example',async()=>{
  const tools=[];
  await registerWebMCP({registerTool:tool=>tools.push(tool)});
  assert.equal(tools.length,4);
  for(const tool of tools){
    const invalid=await tool.execute({id:'public',threshold:11});
    assert.equal(invalid.ok,false);
    assert.ok(invalid.reason.includes(publicIds.join(', ')));
    assert.match(invalid.reason,/0 to 10 pp/);
    assert.deepEqual(tool.inputSchema.properties.id.enum,publicIds);
    for(const id of ['public','offset']){
      const result=await tool.execute({id,threshold:10});
      assert.equal(result.ok,true);
      assert.equal(result.id,id);
    }
  }
});
