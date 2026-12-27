'use strict';
const byId = id => document.getElementById(id);
const money = p => `£${(p/100).toFixed(2)}`;
const kg = g => `${(g/1000).toFixed(2)} kg`;
const time = h => `${String(h).padStart(2,'0')}:00`;
function note(before, after, format){
  const d=before-after, pct=before ? Math.abs(d)/before*100 : null;
  const label=Math.abs(d)<1e-8?'Same as baseline':pct===null?'Higher vs zero baseline':`${pct<0.1?'Less than 0.1':pct>99.95&&pct<100?'Nearly 100':Number(pct.toFixed(1))}% ${d>0?'lower':'higher'} vs baseline`;
  return `${label} (${format(before)})`;
}
let result;
function paint(){
  const model=window.ShiftLab;
  result=model.plan({demand:Number(byId('demand').value),window:byId('window').value,goal:byId('goal').value});
  const {base,optimized,before,after}=result;
  const baselineByHour=new Map(base.map(row=>[row.h,row]));
  byId('demand-label').textContent=`${after.energy.toFixed(1)} kWh`;
  byId('energy').textContent=`${after.energy.toFixed(1)} kWh`;
  byId('cost').textContent=money(after.pence);
  byId('carbon').textContent=kg(after.grams);
  byId('cost-note').textContent=note(before.pence,after.pence,money);
  byId('carbon-note').textContent=note(before.grams,after.grams,kg);
  const selected=optimized.filter(x=>x.kwh>0).map(x=>time(x.h));
  byId('explain').textContent=selected.length ? `The optimised schedule uses ${selected.join(', ')}. Each bar is energy in the hour starting at the time shown. The comparison uses the same window and hourly cap in both schedules.` : 'No energy to schedule.';
  const weight=model.modes[byId('goal').value];
  const tradeoff=(after.pence>before.pence+1e-8 || after.grams>before.grams+1e-8) ? ' One metric rises relative to the baseline with this setting.' : '';
  byId('tradeoff').textContent=`Objective: ${100-weight}% cost and ${weight}% carbon after scaling each metric by its own daily peak.${tradeoff}`;
  const compact=window.innerWidth<=660, W=compact?420:950, H=compact?148:153;
  const x0=compact?36:43, plotTop=9, plotBottom=H-26, step=(W-x0-9)/24;
  const yearlessSvg=[];
  const barHeight=kwh=>(plotBottom-plotTop)*kwh/model.limit;
  for(const x of optimized){
    const i=x.h, left=x0+i*step;
    if (!x.allowed) yearlessSvg.push(`<rect x="${left}" y="${plotTop}" width="${step}" height="${plotBottom-plotTop}" fill="#dfe3d7"/>`);
  }
  for(const k of [0,.5,1,1.5]){
    const y=plotBottom-barHeight(k);
    yearlessSvg.push(`<line x1="${x0}" x2="${W-9}" y1="${y}" y2="${y}" stroke="#bfcabb"/><text x="${x0-6}" y="${y+4}" text-anchor="end" font-size="${compact?12:11}">${k}</text>`);
  }
  for(const x of optimized){
    const i=x.h, left=x0+i*step, width=step*.34;
    const first=barHeight(baselineByHour.get(x.h).kwh), second=barHeight(x.kwh);
    if(first>0) yearlessSvg.push(`<rect x="${left+step*.10}" y="${plotBottom-first}" width="${width}" height="${first}" fill="#bc7133"/>`);
    if(second>0) yearlessSvg.push(`<rect x="${left+step*.50}" y="${plotBottom-second}" width="${width}" height="${second}" fill="#23553f"/>`);
    if(i%(compact?4:2)===0)yearlessSvg.push(`<text x="${left+step/2}" y="${H-6}" text-anchor="middle" font-size="${compact?11:12}">${time(i)}</text>`);
  }
  byId('chart').innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Two bar series showing baseline and optimised energy by hour, in kilowatt-hours">${yearlessSvg.join('')}</svg>`;
  byId('rows').innerHTML=optimized.map((x,i)=>`<tr><td>${time(x.h)}${x.allowed?'':' (excluded)'}</td><td>${x.price}</td><td>${x.carbon}</td><td>${baselineByHour.get(x.h).kwh.toFixed(1)}</td><td>${x.kwh.toFixed(1)}</td></tr>`).join('');
}
for(const el of ['demand','window','goal'])byId(el).addEventListener('input',paint);
window.addEventListener('resize',paint);
byId('download').addEventListener('click',()=>{
  const baseByHour=new Map(result.base.map(row=>[row.h,row]));
  const csv=['hour,allowed,price_p_per_kwh,carbon_g_per_kwh,baseline_kwh,optimized_kwh',...result.optimized.map(x=>[time(x.h),x.allowed,x.price,x.carbon,baseByHour.get(x.h).kwh,x.kwh].join(','))].join('\n')+'\n';
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url; a.download='shift-lab-synthetic-schedule.csv'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
});
paint();
