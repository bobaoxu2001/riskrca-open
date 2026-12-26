import test from 'node:test';
import assert from 'node:assert/strict';
import { investigate } from '../evidence.mjs';
import { interpolate, selectedSample } from '../what-if.mjs';

const close=(v,expected)=>assert.ok(Math.abs(v-expected)<1e-9, v+' differs from '+expected);

test('interpolate traffic shares while holding current rejection rates fixed',()=>{
  const d=investigate('mix');
  const original=structuredClone(d);
  assert.deepEqual(interpolate(d,0),{mix:true, values:[80,20],rate:8,difference:-8});
  assert.deepEqual(interpolate(d,50),{mix:true, values:[60,40],rate:12,difference:-4});
  assert.deepEqual(interpolate(d,100),{mix:true, values:[40,60],rate:16,difference:0});
  assert.deepEqual(d,original);
});

test('constant shares shift the slider to segment rates',()=>{
  const d=investigate('drift');
  assert.deepEqual(interpolate(d,0),{mix:false, values:[5,25],rate:9,difference:-4});
  assert.deepEqual(interpolate(d,50),{mix:false, values:[6.5,29],rate:11,difference:-2});
  assert.deepEqual(interpolate(d,100),{mix:false, values:[8,33],rate:13,difference:0});
});

test('custom groups preserve observed totals, with zero and saturated rates',()=>{
  const rows=Array.from({length:8},(_,i)=>({
    name:'Group '+i,
    baseline:{n:100,rejected:10},
    current:{n:100*(i+1),rejected:i===0?0:i===7?800:40}
  }));
  const d=investigate('custom',{rows,coverage:'complete'});
  const start=d.segments.reduce((sum,s)=>sum+s.current.rate/8,0);
  for(let position=0;position<=100;position++){
    const sim=interpolate(d,position);
    close(sim.values.reduce((sum,v)=>sum+v,0),100);
    close(sim.rate,start+(d.current.rate-start)*position/100);
    assert.ok(sim.rate>=0&&sim.rate<=100);
  }
  assert.equal(d.production_action_authorized,false);
});

test('all 36 allocations of unknown outcomes fall within sharp selected-sample bounds',()=>{
  const d=investigate('partial');
  const changes=[];
  for(let b=0;b<=8;b++)for(let c=0;c<=3;c++){
    const sim=selectedSample(d,b,c);
    close(sim.baseline,100*(304+b)/642);
    close(sim.current,100*(93+c)/200);
    changes.push(sim.difference);
  }
  assert.equal(changes.length,36);
  assert.equal(Math.min(...changes).toFixed(2),'-2.10');
  assert.equal(Math.max(...changes).toFixed(2),'0.65');
  assert.equal(d.verdict,'INSUFFICIENT');
  assert.equal(d.mix,null);
  assert.equal(d.within,null);
  assert.throws(()=>interpolate(d,50),/complete segment/);
});

test('invalid controls cannot create fabricated values',()=>{
  const d=investigate('mix'), p=investigate('partial');
  for(const invalid of [NaN,Infinity,-1,101,false,null,undefined,'80'])
    assert.throws(()=>interpolate(d,invalid),RangeError);
  assert.throws(()=>selectedSample(d,0,0),/missing outcomes/);
  for(const invalid of [-1,9,NaN,1.1,'2',false,null])
    assert.throws(()=>selectedSample(p,invalid,0),RangeError);
  assert.throws(()=>selectedSample(p,8,4),RangeError);
});
