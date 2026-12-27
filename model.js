(function (root) {
  'use strict';
  const hours = Object.freeze(Array.from({length:24}, (_, h) => Object.freeze({h,
    price: [13,13,12,12,13,14,17,21,25,27,26,24,22,21,24,28,34,39,43,40,34,26,21,16][h],
    carbon: [230,215,200,194,187,180,170,155,140,120,97,81,70,67,82,106,138,165,208,244,270,281,269,251][h]
  })));
  const modes = Object.freeze({cost: 0, mostlyCost: 25, balanced: 50, mostlyCarbon: 75, carbon: 100});
  const windows = Object.freeze({any: () => true, waking: h => h >= 7 && h < 23, evening: h => h >= 16 && h < 23});
  const limit = 1.5;
  function plan({demand=5, goal='balanced', window='any', data=hours}={}) {
    if (!Object.hasOwn(modes,goal) || !Object.hasOwn(windows,window)) throw Error('Unknown goal or window.');
    if (!Array.isArray(data) || !data.length || new Set(data.map(x=>x.h)).size!==data.length || data.some(x=>!Number.isInteger(x.h)||x.h<0||x.h>23||!Number.isFinite(x.price)||!Number.isFinite(x.carbon)||x.price<0||x.carbon<0)) throw Error('Invalid synthetic profile.');
    if (!Number.isFinite(demand)||demand < 0) throw Error('Energy must be a finite nonnegative number.');
    const eligible = data.filter(x => windows[window](x.h));
    if (demand > eligible.length*limit) throw Error('Window has too little capacity for that energy.');
    const peakPrice = Math.max(...data.map(x=>x.price))||1;
    const peakCarbon = Math.max(...data.map(x=>x.carbon))||1;
    const w = modes[goal]/100;
    const score = x => (1-w)*x.price/peakPrice + w*x.carbon/peakCarbon;
    const baselineRank = x => (x.h-18+24)%24;
    function fill(ranked) {
      let left = demand;
      const kwh = new Map();
      for (const x of ranked) {
        const amount = Math.min(limit,Math.max(0,left));
        kwh.set(x.h,amount);
        left -= amount;
      }
      return data.map(x => ({...x, allowed:windows[window](x.h), kwh:kwh.get(x.h)||0, score:score(x)}));
    }
    function totals(rows) {
      return rows.reduce((acc,x)=>(acc.energy+=x.kwh,acc.pence+=x.kwh*x.price,acc.grams+=x.kwh*x.carbon,acc.score+=x.kwh*x.score,acc),{energy:0,pence:0,grams:0,score:0});
    }
    const base=fill([...eligible].sort((a,b)=>baselineRank(a)-baselineRank(b)));
    const optimized=fill([...eligible].sort((a,b)=>score(a)-score(b)||a.h-b.h));
    return {base,optimized,before:totals(base),after:totals(optimized),capacity:eligible.length*limit};
  }
  const api={hours,modes,windows,limit,plan};
  if (typeof module === 'object' && module.exports) module.exports=api;
  else root.ShiftLab=api;
})(globalThis);
