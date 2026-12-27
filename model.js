(function (root) {
  'use strict';
  const hours = Object.freeze(Array.from({length:24}, (_, h) => Object.freeze({h,
    price: [13,13,12,12,13,14,17,21,25,27,26,24,22,21,24,28,34,39,43,40,34,26,21,16][h],
    carbon: [230,215,200,194,187,180,170,155,140,120,97,81,70,67,82,106,138,165,208,244,270,281,269,251][h]
  })));
  const modes = Object.freeze({cost: 0, mostlyCost: 25, balanced: 50, mostlyCarbon: 75, carbon: 100});
  const windows = Object.freeze({any: () => true, waking: h => h >= 7 && h < 23, evening: h => h >= 16 && h < 23});
  const limit = 1.5;
  function peaks(data) {
    return {price: Math.max(...data.map(x=>x.price))||1, carbon: Math.max(...data.map(x=>x.carbon))||1};
  }
  function weightFor({goal='balanced', weight}={}) {
    if (weight === undefined) {
      if (!Object.hasOwn(modes,goal)) throw Error('Unknown goal or window.');
      return modes[goal]/100;
    }
    if (!Number.isFinite(weight) || weight < 0 || weight > 1) throw Error('Objective weight must be between 0 and 1.');
    return weight;
  }
  function plan({demand=5, goal='balanced', weight, window='any', data=hours}={}) {
    if (!Object.hasOwn(windows,window)) throw Error('Unknown goal or window.');
    const w = weightFor({goal,weight});
    if (!Array.isArray(data) || !data.length || new Set(data.map(x=>x.h)).size!==data.length || data.some(x=>!Number.isInteger(x.h)||x.h<0||x.h>23||!Number.isFinite(x.price)||!Number.isFinite(x.carbon)||x.price<0||x.carbon<0)) throw Error('Invalid synthetic profile.');
    if (!Number.isFinite(demand)||demand < 0) throw Error('Energy must be a finite nonnegative number.');
    const eligible = data.filter(x => windows[window](x.h));
    if (demand > eligible.length*limit) throw Error('Window has too little capacity for that energy.');
    const peak = peaks(data);
    const score = x => (1-w)*x.price/peak.price + w*x.carbon/peak.carbon;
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
    return {base,optimized,before:totals(base),after:totals(optimized),capacity:eligible.length*limit,weight:w,window,demand};
  }
  // The schedule is piecewise constant in the objective weight: it only changes where two
  // hourly scores cross. Collect those crossings exactly, then keep the ones that really move
  // energy between hours. This answers "what would change the recommendation" without a grid.
  const shape = rows => rows.filter(x=>x.kwh>0).map(x=>`${x.h}:${x.kwh.toFixed(9)}`).join(',');
  const usedHours = rows => new Set(rows.filter(x=>x.kwh>0).map(x=>x.h));
  function sensitivity({demand=5, goal='balanced', weight, window='any', data=hours}={}) {
    const current = plan({demand,goal,weight,window,data});
    const w = current.weight;
    if (!Object.hasOwn(windows,window)) throw Error('Unknown goal or window.');
    const eligible = data.filter(x => windows[window](x.h));
    const peak = peaks(data);
    const scaled = eligible.map(x=>({h:x.h, p:x.price/peak.price, c:x.carbon/peak.carbon}));
    const crossings = [];
    for (let i=0;i<scaled.length;i++) for (let j=i+1;j<scaled.length;j++) {
      const dp = scaled[i].p - scaled[j].p, dc = scaled[i].c - scaled[j].c, den = dp - dc;
      if (!den) continue;
      const at = dp/den;
      // include the endpoints: a flat price with one cheap-to-emit hour jumps at w=0
      if (at >= 0 && at <= 1) crossings.push(at);
    }
    const eps = 1e-9;
    const unique = [];
    for (const at of crossings.sort((a,b)=>a-b)) if (!unique.length || at - unique[unique.length-1] > 1e-9) unique.push(at);
    const flips = unique.map(at => {
      const lo = plan({demand,window,data,weight:Math.max(0,at-eps)}).optimized;
      const hi = plan({demand,window,data,weight:Math.min(1,at+eps)}).optimized;
      if (shape(lo) === shape(hi)) return null;
      const before = usedHours(lo), after = usedHours(hi);
      const leaves=[...before].filter(h=>!after.has(h)).sort((a,b)=>a-b);
      const joins=[...after].filter(h=>!before.has(h)).sort((a,b)=>a-b);
      return {weight:at, kind: leaves.length || joins.length ? 'hours' : 'split', leaves, joins,
        beforeCost:lo.reduce((s,x)=>s+x.kwh*x.price,0), afterCost:hi.reduce((s,x)=>s+x.kwh*x.price,0),
        beforeCarbon:lo.reduce((s,x)=>s+x.kwh*x.carbon,0), afterCarbon:hi.reduce((s,x)=>s+x.kwh*x.carbon,0)};
    }).filter(Boolean);
    // A crossing exactly at the current weight means the plan changes there: the stable
    // interval collapses to that single weight instead of spanning the change.
    const exact = flips.find(f=>Math.abs(f.weight-w) <= 1e-12) || null;
    const below = flips.filter(f=>f.weight < w - 1e-12).pop() || null;
    const above = flips.find(f=>f.weight > w + 1e-12) || null;
    return {weight:w, flips, below, above, exact,
      low: exact ? w : (below ? below.weight : 0),
      high: exact ? w : (above ? above.weight : 1),
      hours: [...usedHours(current.optimized)].sort((a,b)=>a-b)};
  }
  const api={hours,modes,windows,limit,plan,sensitivity};
  if (typeof module === 'object' && module.exports) module.exports=api;
  else root.ShiftLab=api;
})(globalThis);
