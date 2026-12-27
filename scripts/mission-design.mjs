import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {reports,makeReport} from '../publisher/site-actions.js';
import {reference} from '../mission/score.mjs';
import {packetForModel,question,instructions} from '../mission/graph.mjs';
import {weights} from './mission-mlx.mjs';
export const digest=data=>createHash('sha256').update(data).digest('hex');
export const root=new URL('../',import.meta.url);
export const sources=['scripts/mission-design.mjs','scripts/mission-bench.mjs','scripts/mission-mlx.mjs',
  'scripts/model-worker.py','mission/graph.mjs','mission/score.mjs','publisher/site-actions.js',
  'evidence.mjs','public-data.mjs','exchange/audit.mjs','exchange/validator.mjs',
  'runtime/kernel.js','runtime/runner.js','runtime/actions.js','runtime/trace.js'];
const samples=[
  [1000,1173,1346,1519,1693,1865,2038,2211,2384,2557,2730,2903,3076],
  [1717,1890,2063,2236,2411,2582,2755,2928,3101,3274,3447,3620,3793],
  [2434,2607,2780,2953,3137,3299,3472,3645,3818,3991,4164,4337,4510],
];
export function design(){
  const cards=samples.flatMap(row=>row.map((sample,i)=>{
    const mode=reports[i],packet=makeReport(sample,mode);
    return {sample,mode,packet,expected:reference(packet),prompt:question(packet)};
  }));
  if(new Set(cards.map(c=>JSON.stringify(packetForModel(c.packet).queues))).size!==39)throw new Error('Require 39 distinct tables.');
  return {
    schema:'dispatch.paired.v1',model:'mlx-community/Qwen3-4B-Instruct-2507-4bit',
    revision:'50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b',weights,
    instructions,cards,
    primary:'Exact decision plus all queue numbers in priority order. Invalid outputs count as misses.',
    secondary:'Incorrect proposed queue list, missing referral, referral despite mandatory hold, generations, tokens, reads and elapsed wall time.',
    order:'Alternate which model condition runs first by card. One attempt each. The same local report is preloaded in both arms.',
    sha256:Object.fromEntries(sources.map(name=>[name,digest(readFileSync(new URL(name,root)))])),
  };
}
