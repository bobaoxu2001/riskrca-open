// Inspect locally generated logs without installing an inference framework.
// This tests recorded read coverage, not the truth of a model's prose.
import {summarize} from '../model-score.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {investigate as current} from '../evidence.mjs';

// This identifier refers to the engine in the published 51e8d88 release.
// Never execute a path supplied by a log.
const v3digest='1b0bc0af1fdbf1a6c111a4ab14802c92bcb983a76699c9490b82934023f0dff9';

const v4digest='e0c6f01ca924bcf5ca64093f8d68922a4bf39d51c5a6d94b4e738453a387bfd2';
const versions=new Map([
  [v3digest,{folder:'../docs/recorded-v3/',label:'Recorded engine 51e8d88'}],
  [v4digest,{folder:'../docs/recorded-v4/',label:'Recorded V4 engine e0c6f01c'}],
]);

// The first three experiments predate the separate public-data digest.
// Pin their exact recorded files instead of treating the digest as optional.
const earlyLogs=new Set([
  '086ce28c5964ac112e6cdf7a8acd2d283516fb28c0a0575fc995be61df60f4b4',
  '34c2f4aaa3b0ecb13f0c6743ec2bef226fb0676b9cc5c5628f2e2e1b08532f46',
  'd472143430e26d709d04ac65210835c79df5c109c1615649f5632daa5ef8eba7'
]);
const archivedAdapters=new Map([
  ['a418a286bda605e67e551c987be741156204248b0939e781dfb612536c61666c','../docs/model-one-choice.txt'],
  ['02fb6389422e24f272972140f0b05aa168c5e40bd05ae3392129eaaf364ebb80','../docs/model-four-choice.txt'],
  ['4a407bd9c9713bf4659eec9bf5b7f2f75756c1cdf80dcb767bb013d93a01fd12','../docs/model-first-staged.txt'],
]);
// The V3 and V4 model recordings used the same pre-Dispatch graph through V6.
// Pin the manifest, resolved graph and action module together to prevent mixing
// their historical scores with new Dispatch-capable runs.
const preDispatch='c66db64c4853721a7e63b62d3a7d342ddb83be8648855bb12a1f35ed9a8399fa';
const graphFiles=new Set(['agent-manifest.json','./riskrca.network.json','site-actions.js']);
const sources = new Set([
  'agent-manifest.json', './riskrca.network.json', 'evidence.mjs', 'public-data.mjs',
  'protocol-actions.mjs', 'site-actions.js', 'runtime/runner.js',
]);
const inputs = process.argv.slice(2);
if (!inputs.length) throw new Error('Pass one or more JSON logs produced by model-run.mjs.');
for (const filename of inputs) {
  const bytesLog=readFileSync(filename);
  const {sha256, model, trials} = JSON.parse(bytesLog);
  const allowed = new Set(sources);
  const oldGraph=sha256['agent-manifest.json']===preDispatch;
  if(!oldGraph)for(const f of ['protocol-dispatch.mjs','exchange/audit.mjs','exchange/peer.mjs','exchange/validator.mjs'])allowed.add(f);
  if(versions.has(sha256['evidence.mjs'])&&!oldGraph)throw Error('Recorded engine requires the archived graph.');
  if (model.collaboration === true) allowed.add('model-collaboration.mjs');
  const early=earlyLogs.has(createHash('sha256').update(bytesLog).digest('hex'));
  if(early) console.log('Early trial: checking public-data against the archived release, no trial-time digest.');
  if (!Object.hasOwn(sha256, './riskrca.network.json')) throw new Error('Missing graph identity');
  if([...allowed].some(file=>!Object.hasOwn(sha256,file)&&!(early&&file==='public-data.mjs'))) throw new Error('Missing source identity');
  const historical=versions.get(sha256['evidence.mjs']);
  if(early){
    const archived=readFileSync(new URL('../docs/recorded-v3/public-data.mjs',import.meta.url));
    if(createHash('sha256').update(archived).digest('hex')!=='d2f279f2bae35350965392a6cf5b064b7bc9443acd35e6a7f0a49d1056ee84de')throw new Error('Archived input changed');
  }
  for (const [file, digest] of Object.entries(sha256)) {
    if (!allowed.has(file)) throw new Error('Unexpected source name');
    const dir=oldGraph&&graphFiles.has(file)?'../docs/recorded-v6-graph/':
      historical&&['evidence.mjs','public-data.mjs'].includes(file)?historical.folder:'../';
    const archived = file === 'model-collaboration.mjs' && archivedAdapters.get(digest);
    const bytes = readFileSync(new URL(archived || dir + file, import.meta.url));
    if (createHash('sha256').update(bytes).digest('hex') !== digest) {
      throw new Error('Source changed since this run: ' + file);
    }
  }
  console.log(filename, model.weightsSHA256.slice(0, 12), model.collaboration ? 'staged tools' : model.toolFirst ? 'tool-first' : 'unconstrained');
  const engine=historical?(await import(historical.folder+'evidence.mjs')).investigate:current;
  console.log(historical?.label??'Current engine');
  console.log(oldGraph?'Archived pre-Dispatch graph · no Dispatch model result':'Current graph');
  console.table(trials.map(trial=>summarize(engine,trial)));
}
