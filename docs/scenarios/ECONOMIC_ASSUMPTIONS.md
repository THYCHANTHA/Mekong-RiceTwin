# Economic assumptions (Day 8, gate G7)

> **ILLUSTRATIVE ESTIMATE from user-configured or synthetic placeholder prices. Not real Cambodian farm profit and not measured farmer income.** Every economic output in the application, the API and the exports carries this label.

## 1. Formulas (`backend/src/ricetwin/scenarios/economics.py`, a calculator separate from the crop engine)
* harvest quantity (kg) = simulated yield (t/ha) x 1000 x area (ha)
* **Revenue = harvest quantity (kg) x selling price (USD/kg)**
* total cost = sum of (cost per ha x area) over seed, fertilizer, labor, irrigation, other operating expenses
* **Profit = Revenue - total cost**; profit per hectare = profit / area
* break-even price (USD/kg) = total cost / harvest quantity (undefined, `null`, when nothing is harvested)
Currency: USD. The yield used is the engine's **dry grain yield** by default; the fresh-weight yield can be selected (`yield_basis`). The arithmetic is done on the server and shown as returned; the front end performs no calculation. Tests check the arithmetic by hand-computed cases and that every output follows the inputs (nothing is hardcoded).

## 2. Assumptions (all editable in the application, all validated: finite, non-negative, area > 0)
| Assumption | Field | Default | Unit |
|---|---|---|---|
| Selling price | `price_per_kg_usd` | 0.3 | USD/kg |
| Seed cost | `seed_cost_per_ha_usd` | 60.0 | USD/ha |
| Fertilizer cost | `fertilizer_cost_per_ha_usd` | 150.0 | USD/ha |
| Labor cost | `labor_cost_per_ha_usd` | 300.0 | USD/ha |
| Irrigation cost | `irrigation_cost_per_ha_usd` | 0.0 | USD/ha |
| Other operating expenses | `other_cost_per_ha_usd` | 80.0 | USD/ha |
| Area | `area_ha` | 1.0 | ha |
| Yield basis | `yield_basis` | dry | dry / fresh |

**Status of the defaults: `ILLUSTRATIVE_PLACEHOLDER_NOT_MARKET_DATA`.** They are round placeholder numbers of a plausible order of magnitude. They are **not** taken from any market survey, price statistic or farm-budget study, and no source is cited because none was used. Replace them with your own figures before drawing any conclusion. When the defaults are in use the interface says "ILLUSTRATIVE PLACEHOLDERS, not market data"; when you change them it says they were set by you.

## 3. Modelling choices and limits
* Costs are per hectare and applied **equally to all scenarios** (the management is not changed between them); the modelled baseline is rainfed, so the irrigation cost defaults to 0.
* No price response to yield loss, no quality effects, no risk, discounting, insurance, taxes, rent, interest, labour changes, post-harvest losses or storage.
* Excess-water scenario: yield is not reduced (no waterlogging response in the engine) while flood-related costs or losses are not modelled, so its profit is not a statement about real flood economics.
* Yields are potential-level and uncalibrated (about twice the national mean), so revenues derived from them are overstated relative to typical smallholder outcomes.

## 4. Values from the real run with the default placeholders (`cmp_1cbe9f734e75a1ac817d`), USD per 1 ha
| Scenario | Harvest (kg) | Gross revenue | Total cost | Profit |
|---|---|---|---|---|
| NORMAL | 7,323 | 2,197 | 590 | 1,607 |
| DROUGHT | 3,493 | 1,048 | 590 | 458 |
| EXCESS WATER | 7,389 | 2,217 | 590 | 1,627 |

These illustrate the arithmetic only.
