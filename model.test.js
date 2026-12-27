'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {plan,hours,limit,windows,modes}=require('./model.js');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('default case matches hand calculations',()=>{
  const p=plan();
  close(p.before.pence,1.5*(43+40+34)+0.5*26);
  close(p.after.pence,1.5*(24+22+21)+0.5*24);
  close(p.before.grams,1.5*(208+244+270)+0.5*281);
  close(p.after.grams,1.5*(81+70+67)+0.5*82);
});
test('feasibility across all windows, goals and slider positions',()=>{
  for(const window of Object.keys(windows)) for(const goal of Object.keys(modes)) for(let demand=0;demand<=9;demand+=.5){
    const p=plan({window,goal,demand});
    for(const rows of [p.base,p.optimized]){
      close(rows.reduce((s,x)=>s+x.kwh,0),demand);
      for(const r of rows){assert.ok(r.kwh>=0&&r.kwh<=limit);if(!windows[window](r.h))assert.equal(r.kwh,0);}
    }
    assert.ok(p.after.score<=p.before.score+1e-9);
  }
});
test('greedy optimum agrees with brute force under independent enumeration',()=>{
  for(let seed=1;seed<=8;seed++){
    const data=Array.from({length:5},(_,h)=>({h,price:(seed*17+h*31+h*h*11)%41+2,carbon:(seed*13+h*61+h*h*19)%250+24}));
    const pMax=Math.max(...data.map(d=>d.price)), cMax=Math.max(...data.map(d=>d.carbon));
    for(const [goal,weight] of Object.entries(modes)) for(let units=0;units<=15;units++){
      let best=Infinity;
      const scores=data.map(d=>(1-weight/100)*d.price/pMax+(weight/100)*d.carbon/cMax);
      function enumerate(h,left,score){if(h===5){if(left===0)best=Math.min(best,score);return;}for(let q=0;q<=Math.min(left,3);q++)enumerate(h+1,left-q,score+0.5*q*scores[h]);}
      enumerate(0,units,0);
      close(plan({data,goal,demand:units/2}).after.score,best);
    }
  }
});
test('malformed input and an impossible demand are rejected',()=>{
  assert.throws(()=>plan({window:'evening',demand:11}),/capacity/);
  assert.throws(()=>plan({demand:-2}),/nonnegative/);
  assert.throws(()=>plan({goal:'not-a-goal'}),/Unknown/);
  assert.throws(()=>plan({data:[hours[0],hours[0]]}),/Invalid/);
  assert.throws(()=>plan({data:[{h:0,price:2,carbon:NaN}]}),/Invalid/);
});
test('ties are deterministic',()=>{
  const data=[{h:4,price:1,carbon:1},{h:2,price:1,carbon:1},{h:3,price:1,carbon:1}];
  assert.deepEqual(plan({data,demand:2}).optimized.map(x=>x.kwh),[0,1.5,.5]);
});
test('capacity is exact and carbon falls as its weight rises',()=>{
  const opts={window:'evening', demand:10.5};
  close(plan(opts).after.energy,10.5);
  assert.throws(()=>plan({...opts,demand:10.5+5e-10}),/capacity/);
  const data=[{h:4,price:0,carbon:280},{h:0,price:10,carbon:120},{h:22,price:60,carbon:0}];
  const trade=Object.keys(modes).map(goal=>plan({data,goal,demand:2.25}).after);
  for(let i=1;i<trade.length;i++){
    assert.ok(trade[i].grams<=trade[i-1].grams+1e-8);
    assert.ok(trade[i].pence>=trade[i-1].pence-1e-8);
  }
});
test('positive price scaling is invariant below one and zero profiles are finite',()=>{
  const data=[{h:8,price:.05,carbon:10},{h:18,price:.4,carbon:0}];
  const options={demand:1.5,goal:'balanced'};
  const selected=d=>plan({...options,data:d}).optimized.find(x=>x.kwh>0).h;
  assert.equal(selected(data),18);
  assert.equal(selected(data.map(x=>({...x,price:x.price*1024}))),18);
  const p=plan({...options,data:data.map(x=>({...x,price:0,carbon:0}))});
  assert.equal(p.after.pence,0); assert.equal(p.after.grams,0); assert.equal(p.after.score,0);
  close(plan({...options,data,demand:1.504}).after.energy,1.504);
});
test('the sensitivity crossings are the only places the schedule can change',()=>{
  const {sensitivity}=require('./model.js');
  for (const opts of [{},{window:'waking'},{window:'evening'},{demand:3},{demand:7.5}]) {
    const s=sensitivity(opts);
    const shape=w=>plan({...opts,weight:w}).optimized.filter(x=>x.kwh>0).map(x=>`${x.h}:${x.kwh.toFixed(9)}`).join(',');
    // start one grid step in: a tie at exactly w=0 is broken by hour, so the first step
    // can be a boundary effect rather than an interior crossing
    let previous=shape(1/2000);
    for (let i=2;i<=2000;i++) {
      const w=i/2000, now=shape(w);
      if (now!==previous) {
        assert.ok(s.flips.some(f=>Math.abs(f.weight-w)<=1/2000+1e-9),`unreported change near ${w}`);
        previous=now;
      }
    }
    if (!s.exact) {
      assert.equal(shape(Math.min(1,s.low+1e-6)),shape(s.weight));
      assert.equal(shape(Math.max(0,s.high-1e-6)),shape(s.weight));
    } else {
      assert.equal(s.low,s.weight); assert.equal(s.high,s.weight);
    }
    assert.ok(s.low<=s.weight && s.weight<=s.high);
    for (const f of s.flips) { assert.ok(f.weight>=0 && f.weight<=1); assert.ok(f.kind==='hours'||f.kind==='split'); }
  }
});
test('a numeric weight reproduces the matching goal and rejects nonsense',()=>{
  const {sensitivity}=require('./model.js');
  const shape=w=>plan({weight:w}).optimized.filter(x=>x.kwh>0).map(x=>x.h).join(',');
  assert.equal(shape(0),plan({goal:'cost'}).optimized.filter(x=>x.kwh>0).map(x=>x.h).join(','));
  assert.equal(shape(1),plan({goal:'carbon'}).optimized.filter(x=>x.kwh>0).map(x=>x.h).join(','));
  assert.equal(shape(0.25),plan({goal:'mostlyCost'}).optimized.filter(x=>x.kwh>0).map(x=>x.h).join(','));
  assert.throws(()=>plan({weight:1.4}),/between 0 and 1/);
  assert.throws(()=>plan({weight:NaN}),/between 0 and 1/);
  assert.equal(sensitivity({weight:0}).flips.filter(f=>f.weight<0).length,0);
});
test('a flat profile has no crossings and an empty demand has no flips',()=>{
  const {sensitivity}=require('./model.js');
  const flat=[{h:0,price:10,carbon:100},{h:1,price:10,carbon:100},{h:2,price:10,carbon:100}];
  assert.deepEqual(sensitivity({data:flat,demand:2}).flips,[]);
  assert.deepEqual(sensitivity({demand:0}).flips,[]);
});
test('a crossing at the current weight collapses the stable interval',()=>{
  const {sensitivity}=require('./model.js');
  const data=[{h:0,price:10,carbon:200},{h:1,price:20,carbon:100},{h:2,price:40,carbon:400},{h:3,price:40,carbon:400}];
  const s=sensitivity({data,demand:1.5,weight:0.5});
  assert.ok(s.flips.some(f=>Math.abs(f.weight-0.5)<1e-9),'the crossing at 0.5 is reported');
  assert.ok(s.exact,'the current weight is a crossing');
  close(s.low,0.5); close(s.high,0.5);
  const q=sensitivity({data,demand:1.5,weight:0.2});
  assert.equal(q.exact,null);
  close(q.high,0.5); close(q.low,0);
});
test('a schedule that jumps at an endpoint is reported, not hidden',()=>{
  const {sensitivity}=require('./model.js');
  const data=Array.from({length:4},(_,h)=>({h,price:28,carbon:h===3?100:200}));
  const zero=sensitivity({data,demand:1.5,weight:0});
  assert.ok(zero.flips.some(f=>f.weight===0),'the jump at w=0 is reported');
  const f=zero.flips.find(x=>x.weight===0);
  assert.deepEqual(f.leaves,[0]); assert.deepEqual(f.joins,[3]);
  assert.equal(zero.exact!==null,true,'a cost-only weight sits on the jump');
  close(zero.low,0); close(zero.high,0);
  const above=sensitivity({data,demand:1.5,weight:0.5});
  assert.equal(above.flips.some(f=>f.weight===0),true);
  close(above.low,0);
});
