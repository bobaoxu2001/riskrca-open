// NYC Open Data, erm2-nwe9. See sources/nyc-311.json and scripts/check-nyc.mjs.
// "rejected" is the generic event-count slot in the existing wire format.
// Here it means no closure recorded on the filing date, never ad rejections.
export const publicCase = Object.freeze({
  id: 'public', title: 'NYC 311', source: 'Public aggregate',
  description: 'NYC 311 heat and hot water requests to HPD in the Bronx and Brooklyn, Jan 13–19 vs Jan 20–26, 2025. The event count (rejected) means no same-day closure recorded. One later-window request lacks a closure stamp. This is a record measure, not evidence of repair times or service quality.',
});
export const publicRows = [
  {name:'Bronx', baseline:{n:4734,rejected:4004},current:{n:7865,rejected:6869}},
  {name:'Brooklyn',baseline:{n:2870,rejected:2544},current:{n:5370,rejected:4993}},
];
