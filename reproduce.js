'use strict';
const {hours,plan}=require('./model.js');
const rows=['All hours','Waking hours','Evening only','Lower load','Higher load','Cost only','Carbon only'];
const scenarios=[{}, {window:'waking'}, {window:'evening'}, {demand:3}, {demand:7}, {goal:'cost'}, {goal:'carbon'}];
if(process.argv.includes('--profile')){
  console.log('hour,price_p_per_kwh,carbon_g_per_kwh');
  for(const x of hours)console.log(`${x.h},${x.price},${x.carbon}`);
} else {
  console.log('case,demand_kwh,baseline_cost_p,model_cost_p,baseline_carbon_g,model_carbon_g');
  for(const [i,s] of scenarios.entries()){
    const {before,after}=plan(s);
    console.log([rows[i],after.energy,before.pence,after.pence,before.grams,after.grams].join(','));
  }
}
