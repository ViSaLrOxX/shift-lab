'use strict';
// Prints the objective weights at which the recommended schedule changes.
// Run: node what-would-change.js [demand] [window]
const {plan,sensitivity,modes}=require('./model.js');
const demand=Number(process.argv[2]||5), window=process.argv[3]||'any';
const fmt=w=>`${(w*100).toFixed(1)}% carbon / ${((1-w)*100).toFixed(1)}% cost`;
const hours=rows=>rows.filter(x=>x.kwh>0).map(x=>String(x.h).padStart(2,'0')+':00').join(' ');
const s=sensitivity({demand,window});
console.log(`Demand ${demand} kWh, window ${window}`);
console.log(`Current (balanced) plan: ${hours(plan({demand,window,goal:'balanced'}).optimized)}`);
console.log(`Plan holds for carbon weights from ${fmt(s.low)} to ${fmt(s.high)}.`);
if(!s.flips.length){console.log('No objective weight between 0% and 100% changes which hours are used.');}
for(const f of s.flips){
  const leaves=f.leaves.map(h=>String(h).padStart(2,'0')+':00').join(', ')||'(split only)';
  const joins=f.joins.map(h=>String(h).padStart(2,'0')+':00').join(', ')||'(split only)';
  console.log(`  at ${fmt(f.weight)}: ${leaves} leaves the plan, ${joins} joins it`);
}
for(const [goal,w] of Object.entries(modes)){
  const p=plan({demand,window,weight:w/100});
  console.log(`  ${goal.padEnd(12)} cost ${p.after.pence.toFixed(1)}p  carbon ${p.after.grams.toFixed(1)}g  hours ${hours(p.optimized)}`);
}
