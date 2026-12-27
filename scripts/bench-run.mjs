// Offline V5 comparison. A single MLX process serves fresh, independent contexts.
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {isDeepStrictEqual} from 'node:util';
import {cards} from '../bench/cards.mjs';
import {facts,instructions,probe,question,rules,score} from '../bench/probe.mjs';

const root=new URL('../',import.meta.url);
const digest=v=>createHash('sha256').update(v).digest('hex');
const sources=['bench/cards.mjs','bench/probe.mjs','scripts/bench-run.mjs','scripts/model-worker.py',
  'evidence.mjs','public-data.mjs','runtime/actions.js','runtime/runner.js','runtime/kernel.js'];
const design={
  schema:'riskrca.bench.v1',model:'mlx-community/Qwen3-4B-Instruct-2507-4bit',
  revision:'50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b',
  weights:'2a73c6c248601ab904e035548abd8e6abb65ea27dcb5f342fb0a8910eb44173f',
  caseCount:cards.length,system:instructions,
  questionDigest:digest(JSON.stringify(cards.map(c=>[c.id,question(c),c.expected]))),
  primary:'Exact single-code match after trimming. Failures score zero. One attempt per arm per card.',
  arms:['plain','rules','checks'],
  sha256:Object.fromEntries(sources.map(name=>[name,digest(readFileSync(new URL(name,root)))])),
};
const freeze=new URL('bench/freeze.json',root);
if(process.argv[2]==='--freeze'){
  writeFileSync(freeze,JSON.stringify({frozenAt:new Date().toISOString(),design},null,2)+'\n',{flag:'wx'});
  console.log(digest(readFileSync(freeze)));
  process.exit(0);
}
const locked=readFileSync(freeze);
if(!isDeepStrictEqual(JSON.parse(locked).design,design))throw new Error('Frozen sources or questions changed.');
const dir=process.argv[2];
if(!dir)throw new Error('Pass the local model directory.');
globalThis.fetch=()=>{ throw new Error('Offline evaluation.'); };
const startedAt=new Date().toISOString();
const child=spawn(process.env.PYTHON||'python3',['-Bu',fileURLToPath(new URL('scripts/model-worker.py',root)),dir],
  {stdio:['pipe','pipe','inherit']});
const pipe=createInterface({input:child.stdout})[Symbol.asyncIterator]();
async function receive(){
  const {value,done}=await pipe.next();
  if(done)throw new Error('Offline worker stopped.');
  return JSON.parse(value);
}
async function generate(request){
  child.stdin.write(JSON.stringify(request)+'\n');
  return receive();
}
try {
  const model=await receive();
  if(model.weightsSHA256!==design.weights||model.toolFirst||model.thinking||model.temperature!==0)throw new Error('Unexpected model.');
  const trials=[];
  const output={schema:design.schema,freezeSHA256:digest(locked),node:process.version,startedAt,model,trials};
  console.error('Weights verified. Frozen design',output.freezeSHA256);
  for(const [i,card] of cards.entries()){
    const row={id:card.id};
    const t=performance.now();
    const answer=rules(facts(card));
    row.rules={answer,elapsedMs:+(performance.now()-t).toFixed(3)};
    for(const arm of (i%2?['checks','plain']:['plain','checks'])){
      row[arm]=await probe(card,arm==='checks',generate);
    }
    trials.push(row);
    console.error(row.id,[row.plain,row.rules,row.checks].map(r=>score(r.answer,card.expected)?'+':'-').join(''),
      row.checks.receipts.map(r=>r.tool.slice(8)).join(',')||'no checks',row.plain.error||'',row.checks.error||'');
    if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(output,null,2)+'\n');
  }
  output.finishedAt=new Date().toISOString();
  console.log(JSON.stringify(output,null,2));
} finally {child.stdin.end();}
