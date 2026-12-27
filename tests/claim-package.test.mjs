import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const source=fileURLToPath(new URL('../reviewer/',import.meta.url));
test('install the archive offline and use its CLI and ESM export from a clean consumer',async()=>{
  const temp=await mkdtemp(join(tmpdir(),'second-look-install-'));
  const cwd=join(temp,'consumer');
  try{
    await mkdir(cwd);
    const env={...process.env,npm_config_cache:join(temp,'cache'),npm_config_offline:'true',
      npm_config_ignore_scripts:'true',npm_config_update_notifier:'false',npm_config_audit:'false',
      npm_config_fund:'false',npm_config_userconfig:join(temp,'empty-config')};
    const run=(exe,args,status=0,input='')=>{
      const r=spawnSync(exe,args,{cwd,env,encoding:'utf8',input,timeout:45000});
      assert.equal(r.status,status,r.error?.message||r.stderr||r.stdout);
      return r;
    };
    const archive=JSON.parse(run('npm',['pack',source,'--offline','--ignore-scripts','--json']).stdout)[0];
    assert.equal(archive.name,'@riskrca/second-look');
    assert.equal(archive.filename,'riskrca-second-look-2.1.0.tgz');
    assert.deepEqual(archive.files.map(f=>f.path).sort(),[
      'claim.mjs','cli.mjs','package.json','claim.schema.json','claim.v1.schema.json',
      'example.json','legacy-example.json','wrong-example.json','wrong-target.json',
      'CLAIMS.md','INSTALL.md','METHOD.md','LICENSE','NOTICE',
    ].sort());
    run('npm',['install','--offline','--ignore-scripts','--no-audit','--no-fund','--no-save',
      '--no-package-lock','./'+archive.filename]);
    const cli=join(cwd,'node_modules/.bin/second-look');
    const root=join(cwd,'node_modules',archive.name);
    const example=join(root,'example.json'),wrong=join(root,'wrong-target.json'),legacy=join(root,'legacy-example.json');
    assert.deepEqual(await readFile(join(root,'claim.mjs')),await readFile(join(source,'claim.mjs')));
    const api=run(process.execPath,['--input-type=module','--eval',
      "import {parseClaim,verifyClaim} from '@riskrca/second-look';"+
      "import {readFileSync} from 'node:fs';"+
      "console.log(verifyClaim(parseClaim(readFileSync(0,'utf8')),{requireV2:true}).assignmentOK);"],
      0,await readFile(example));
    assert.equal(api.stdout.trim(),'true');
    const threshold=JSON.parse(await readFile(example,'utf8')).threshold;
    const pin='--expect-threshold='+threshold,conflict='--expect-threshold='+(threshold===4?3:4);
    assert.equal(JSON.parse(run(cli,[pin,'--require-v2',example]).stdout).ok,true);
    assert.deepEqual(JSON.parse(run(cli,[conflict,example],1).stdout).failed,['threshold']);
    assert.equal(run(cli,['--correct',conflict,example],2).stdout,'');
    for(const args of [[pin,pin],['--expect-threshold=NaN'],['--expect-threshold=-1'],['--expect-threshold=10.1']])
      assert.equal(run(cli,[...args,example],2).stdout,'');
    const good=JSON.parse(run(cli,['--require-v2',example]).stdout);
    assert.equal(good.ok,true);
    assert.equal(good.assignmentOK,true);
    assert.equal(good.production_action_authorized,false);
    const bad=JSON.parse(run(cli,['--require-v2',wrong],1).stdout);
    assert.deepEqual(bad.failed,['targets']);
    assert.deepEqual(bad.expected.targets,[2]);
    assert.equal(bad.arithmeticOK,true);
    const original=await readFile(wrong);
    const fixed=run(cli,['--correct','--require-v2',wrong]).stdout;
    assert.deepEqual(await readFile(wrong),original);
    const corrected=JSON.parse(run(cli,['-','--require-v2'],0,fixed).stdout);
    assert.ok(corrected.ok&&corrected.assignmentOK);
    const old=JSON.parse(run(cli,[legacy]).stdout);
    assert.equal(old.assignmentOK,null);
    assert.match(old.limitation,/V1/);
    assert.match(run(cli,['--require-v2',legacy],2).stderr,/V2/);
    const sensitive=(await readFile(example,'utf8')).replace('Established','Private example');
    assert.doesNotMatch(run(cli,[],0,sensitive).stdout,/Private example|8000/);
    for(const input of ['{"private":"sensitive"}',' '.repeat(32769),Buffer.of(0xff),sensitive.replace('"threshold":','"threshold":5,"threshold":')]){
      const error=run(cli,['-'],2,input);
      assert.equal(error.stdout,'');
      assert.doesNotMatch(error.stderr,/Private example|sensitive/);
    }
  }finally{await rm(temp,{recursive:true,force:true});}
});
