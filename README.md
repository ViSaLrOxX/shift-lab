# Shift Lab: same energy, a better hour

A reproducible 24-hour model for deciding when to run flexible electricity loads. Open `index.html` from this folder in a browser. It runs offline with no accounts, dependencies, or external requests. Change how much electricity is needed, which hours are allowed, and whether to prioritise price or carbon. Download the hourly schedule as CSV or open the detailed table. The figures are illustrative, not measurements or forecasts.

## Version 2

The objective now has five cost/carbon weights, with cost first in each label. Weights apply after scaling by the separate profile peaks and the summary warns when a metric worsens versus the baseline. The model rejects demand above the available hourly capacity, and the original balanced case is unchanged.

## Version 3: what would change the plan

`plan()` now accepts a numeric `weight` between 0 and 1 as well as the five preset goals, and `sensitivity()` reports the exact objective weights at which the recommended schedule changes. The schedule is piecewise constant in that weight: it can only change where two hourly scores cross, so the crossings are computed in closed form (the score is linear in the weight) and each reported crossing is confirmed by evaluating the plan either side of it. No search or grid is involved.

```
node what-would-change.js 5 any
Demand 5 kWh, window any
Current (balanced) plan: 11:00 12:00 13:00 14:00
Plan holds for carbon weights from 41.2% carbon / 58.8% cost to 100.0% carbon / 0.0% cost.
  at 15.7% carbon / 84.3% cost: 01:00 leaves the plan, 05:00 joins it
  at 28.8% carbon / 71.2% cost: 05:00 leaves the plan, 13:00 joins it
  at 30.3% carbon / 69.7% cost: the split between hours changes, no hour enters or leaves
  at 33.5% carbon / 66.5% cost: 02:00 leaves the plan, 12:00 joins it
  at 40.4% carbon / 59.6% cost: 04:00 leaves the plan, 11:00 joins it
  at 41.2% carbon / 58.8% cost: 03:00 leaves the plan, 14:00 joins it
```

For the evening window (16:00-23:00) the balanced plan holds from 42.3% to 60.3% carbon weighting: below 42.3% only the split between 16:00 and 17:00 changes, and above 60.3% 21:00 drops out in favour of 18:00. That is the direct answer to "what would change your recommendation", and it is a property of the model rather than a sampled approximation.

The suite is now 10 tests, including a 2,000-point grid check that no schedule change happens away from a reported crossing, and that the reported interval really is stable at both ends.

## Decision and model

The decision is how much flexible energy, in kWh, to assign to each hour of a day. The illustrative use case is a flexible load in shared student accommodation, such as a controllable charging or heating load. It does not represent any named supplier or appliance.

- `x[h]` is energy assigned to hour `h`. Each eligible hour can take from 0 to 1.5 kWh; disallowed hours are fixed at zero.
- Total scheduled energy equals the selected daily demand. The baseline takes eligible hours starting from 18:00, wrapping to the next available hour when necessary, and obeys the same limits.
- The optimiser minimises the sum of `x[h] × s[h]`. For the balanced case, `s[h] = 0.5 × price[h]/max(price) + 0.5 × carbon[h]/max(carbon)`. Cost-only and carbon-only set one of those weights to zero. Price is in pence/kWh, and carbon intensity is in grams CO₂e/kWh.
- The solver fills hours in increasing score, breaking ties by hour. This is exact for this linear, divisible single-load problem: shifting energy from a used higher-score hour to an unfilled lower-score hour reduces the objective while preserving feasibility. When no such exchange remains, filling in sorted order is optimal. A lower weighted score does not guarantee improvement on both separate metrics in every profile.

## Worked example and sensitivity

With 5 kWh and any hour allowed, the baseline allocates 1.5 kWh each at 18:00, 19:00 and 20:00, and 0.5 kWh at 21:00. It costs 188.5p and corresponds to 1,223.5 g CO₂e in the synthetic profile. The balanced schedule instead uses 1.5 kWh each at 11:00, 12:00 and 13:00, and 0.5 kWh at 14:00: 112.5p and 368 g. Those are approximately 40% and 70% lower, respectively, within this model. They are not a claim about real-world savings.

| 5 kWh case | Cost | Emissions |
| --- | ---: | ---: |
| Evening-first baseline | 188.5p | 1,223.5 g |
| Any hours, balanced | 112.5p | 368 g |
| Any hours, cost only | 62p | 1,043.5 g |
| Evening only, balanced | 154p | 998.5 g |

The cost-only option costs less here, but the carbon result is much worse than balanced. When evening use is mandatory, the benefit shrinks. `sensitivity.csv` adds 3 kWh and 7 kWh comparisons.

## What this does not model

All 24 input values for tariff and carbon intensity are hand-authored synthetic numbers, deliberately constructed to show tradeoffs. The model assumes perfect knowledge of those values, energy that can be split freely across hours, no demand charges or fixed fees, and no storage losses. It does not impose start/finish constraints for non-interruptible appliances or represent marginal grid emissions. It is an explanatory model and does not control equipment. Before using the idea operationally, replace the profiles with licensed, time-aligned data and validate appliance and grid assumptions.

## Reproduce and check

Use Node 18 or later:

```sh
node --test model.test.js
node reproduce.js
node reproduce.js --profile
```

The tests check a hand-calculated case, feasibility at every UI setting, deterministic ties, invalid inputs, and an independent brute-force enumeration of 640 small cases. `synthetic-profile.csv` contains the complete input data. `sensitivity.csv` contains exact decimal results, before display rounding.

## Submission status and attribution

Development package only. Nothing has been posted to a repository, entered into Devpost, or sent to judges. AI designed, wrote, and tested this prototype during the event window after Vishal requested a build. Do not claim he personally built or tested it unless he does so and can accurately describe his contribution. The organiser requires substantive AI assistance and verification to be disclosed.

Event rules: https://gil-math-modeling.devpost.com/rules
