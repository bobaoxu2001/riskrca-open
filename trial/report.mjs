import {summarize} from './design.mjs';

// Validate and score every selected record before emitting any aggregate.
// Suppress role, assignment, identifiers, paths and individual answers.
export function routingReport(records){
 const s=summarize(records);
 const metrics=[
  ['Wrong reports accepted','wrongAccepted','wrongReports'],
  ['Valid reports sent back','validReturned','validReports'],
  ['Consistent but wrong reports accepted','coherentErrorsMissed',null],
  ['Valid reports held','validHeld','validReports'],
  ['Incomplete reports released or returned','missedHold','incomplete'],
  ['Correct decisions','right','n']
 ];
 const ratio=(arm,key,base)=>arm[key]+'/'+(base?arm[base]:s.participants);
 const seconds=ms=>(ms/1000).toFixed(2);
 return [
 '# Queue review exercise',
 '',
 s.participants+' complete records. Each reviewer saw five reports per condition.',
 '',
 '| Outcome | Fields | Fields plus rate changes |',
 '| --- | ---: | ---: |',
 ...metrics.map(([label,key,base])=>'| '+label+' | '+ratio(s.fields,key,base)+' | '+ratio(s.recompute,key,base)+' |'),
 '| Median time for five (seconds) | '+seconds(s.fields.medianMs)+' | '+seconds(s.recompute.medianMs)+' |',
 '',
 'With rate changes, '+s.moreCorrect+' scored higher, '+s.same+' tied and '+s.fewerCorrect+' scored lower.',
 'Median paired time difference (with minus without rate changes) was '+seconds(s.pairedMedianTimeDeltaMs)+' seconds, including interruptions.',
 '',
 'These are descriptive results from synthetic decisions. Files alone cannot establish consent, independent participation or time saved in practice.'
 ].join('\n');
}
