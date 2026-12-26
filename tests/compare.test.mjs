import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCounts } from '../import-counts.mjs';
import { investigate } from '../evidence.mjs';

const cli = fileURLToPath(new URL('../scripts/compare.mjs', import.meta.url));
const sample = readFileSync(new URL('../inputs-example.csv', import.meta.url), 'utf8');
const run = (args = [], input = sample) => {
  const result = spawnSync(process.execPath, [cli, ...args], { input, encoding:'utf8', timeout:5000 });
  assert.ifError(result.error);
  return result;
};
const failure = (args, input) => {
  const {status,stdout,stderr} = run(args,input);
  assert.equal(status,1);
  assert.equal(stdout,'');
  assert.ok(stderr.trim());
  assert.doesNotMatch(stderr,/PrivateLabel|542975|file:\/\/|\.mjs:\d+|sensitive-path/);
  return stderr;
};

test('help uses no input and reports the local comparison contract', () => {
  const {status,stdout,stderr} = run(['--help'],'PrivateLabel');
  assert.equal(status,0);
  assert.equal(stderr,'');
  assert.match(stdout,/--threshold/);
  assert.match(stdout,/stdin/);
  assert.match(stdout,/32 KiB/);
  assert.doesNotMatch(stdout,/PrivateLabel/);
});

test('default, exact boundary and decimal thresholds reproduce the browser calculation', () => {
  for (const [args, threshold] of [[[],2],[['--threshold','0'],0],[['--threshold','7'],7],
    [['--threshold=7.01'],7.01],[['--threshold','10.0'],10],[['--threshold','.5'],0.5]]) {
    const {status,stdout,stderr} = run(args);
    assert.equal(status,0);
    assert.equal(stderr,'');
    assert.equal(stdout.trim().split('\n').length,1);
    const output = JSON.parse(stdout);
    assert.deepEqual(output, investigate('custom',{rows:parseCounts(sample), threshold}));
    assert.equal(output.verdict,threshold>7?'MONITOR':'MIX_SHIFT');
    assert.equal(output.production_action_authorized,false);
  }
});

test('quoted UTF-8 stays intact and insufficient evidence is a successful calculation', () => {
  const data = '\uFEFF' + sample.split('\n')[0] + '\r\n"新广告",10,0,10,0,0,0,complete\r\nWest,1,0,1,1,0,0,complete';
  const result = run([],data);
  assert.equal(result.status,0);
  const d = JSON.parse(result.stdout);
  assert.equal(d.segments[0].name,'新广告');
  assert.equal(d.verdict,'INSUFFICIENT');
  assert.equal(d.production_action_authorized,false);
});

test('bad options and threshold values cannot leak user arguments', () => {
  for (const args of [['--threshold'],['--threshold='],['--unknown','PrivateLabel'],
    ['/sensitive-path/PrivateLabel'],['--threshold','2','--threshold','4'],['--help','PrivateLabel'],
    ...['-1','+1','10.01','NaN','0x2','Infinity','1e0','',' ','542975','PrivateLabel'].map(v=>['--threshold',v])])
    failure(args);
});

test('malformed inputs report line numbers without names or counts', () => {
  for (const input of [sample.replace('New,2000','PrivateLabel,1').replace('500,6000','542975,6000'),
    sample.replace('New','=PrivateLabel'), Buffer.concat([Buffer.from(sample.split('New')[0]),Buffer.from([0xff])])])
    assert.match(failure([],input),/line 3/);
  assert.match(failure([],''),/line 1/);
  assert.match(failure([],'界'.repeat(11000)),/32 KiB/);
});

test('the reader stops at byte 32769 without waiting for EOF', async () => {
  const child = spawn(process.execPath,[cli],{timeout:5000});
  let stderr='', stdout='';
  child.stderr.on('data',b=>stderr+=b);
  child.stdout.on('data',b=>stdout+=b);
  const closed = new Promise((resolve,reject)=>{
    child.on('error',reject);
    child.on('close',resolve);
  });
  child.stdin.write(Buffer.alloc(32769,65));
  assert.equal(await closed,1);
  assert.match(stderr,/32 KiB/);
  assert.equal(stdout,'');
});

test('legacy coverage stays unverified unless confirmed, with matching JSON for explicit declarations', () => {
  const legacy = readFileSync(new URL('../inputs-legacy.csv', import.meta.url),'utf8');
  const defaulted = run([],legacy);
  assert.equal(defaulted.status,0);
  assert.deepEqual(JSON.parse(defaulted.stdout),investigate('custom',{rows:parseCounts(legacy)}));
  assert.equal(JSON.parse(defaulted.stdout).coverage,'unverified');
  assert.equal(JSON.parse(defaulted.stdout).material,false);
  for (const args of [['--coverage','complete','--threshold=2'],['--threshold','2','--coverage=complete']]) {
    const reported = run(args,legacy);
    assert.equal(reported.status,0);
    assert.deepEqual(JSON.parse(reported.stdout),investigate('custom',{rows:parseCounts(legacy),coverage:'complete'}));
    assert.equal(JSON.parse(reported.stdout).material,true);
  }
});

test('CLI returns masked group warnings and bounded unknowns independently of aggregate alerts', () => {
  for (const example of ['offset','incomplete']) {
    const input = readFileSync(new URL('../inputs-'+example+'.csv',import.meta.url),'utf8');
    const report = run([],input);
    assert.equal(report.status,0);
    const d = JSON.parse(report.stdout);
    assert.equal(d.material,false);
    assert.equal(d.segmentReview.masked,example==='offset');
    assert.equal(d.bounds!==null,example==='incomplete');
    assert.deepEqual(d,investigate('custom',{rows:parseCounts(input)}));
  }
});

test('CLI rejects conflicting, invalid and repeated coverage options without exposing input', () => {
  for (const args of [['--coverage'],['--coverage','PrivateLabel'],['--coverage=unverified'],
    ['--coverage=complete','--coverage=complete']]) failure(args,sample);
  failure(['--coverage','complete'],readFileSync(new URL('../inputs-incomplete.csv',import.meta.url),'utf8'));
});
