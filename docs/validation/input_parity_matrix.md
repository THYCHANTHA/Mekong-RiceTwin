# Input parity matrix: OspyAdapter NORMAL vs FAO AquaCrop 7.3 (Day 5, design only)

**Status: DESIGN. No FAO 7.3 file has been generated or run, so no row below is verified as equivalent.** FAO file formats were not read from the
FAO repository in this session (only README/COPYRIGHT text); every FAO-side entry therefore states what must be checked, not what is true.
The OSPy side is taken from the installed `aquacrop==3.1.0` source and the Day 4 contract (`scenarios.baseline_request`).

Legend: **SAME-BY-CONSTRUCTION** = the same number can be written to both inputs; **TO VERIFY** = depends on FAO 7.3 semantics not yet read;
**KNOWN DIFFERENCE** = cannot be made identical; **UNKNOWN** = no basis to decide yet.

| # | Setting | OspyAdapter NORMAL (source of truth) | FAO 7.3 counterpart | Status | Comparison affected if not equivalent |
|---|---|---|---|---|---|
| 1 | Weather period | 2021-06-15..2021-12-31 slice of the frozen NASA POWER dataset (weather_daily.csv SHA-256 `22ee20e6...`); engine stops itself at maturity | climate files with the same dates; period set in the project file | TO VERIFY (period start/end convention) | all |
| 2 | Tmin / Tmax | `T2M_MIN`, `T2M_MAX` (deg C, LST), written by column position | temperature file | SAME-BY-CONSTRUCTION numbers; file layout TO VERIFY | canopy, biomass (temperature stress, GDD) |
| 3 | Precipitation | `PRECTOTCORR` mm/day | rainfall file | SAME-BY-CONSTRUCTION | runoff, percolation, ponding |
| 4 | Reference ET | Day 3 FAO-56 Penman-Monteith `eto_mm_day` (engine applies a 0.1 mm/day floor) | ETo file with the same numbers; floor behaviour unknown | TO VERIFY | ET, biomass |
| 5 | CO2 | OSPy default CO2 table, linearly interpolated | FAO CO2 file shipped with 7.3 | UNKNOWN (table values may differ) | biomass, yield |
| 6 | Crop | `PaddyRice` (calendar): CCx 0.95, CGC 0.12257/d, CDC 0.0933/d, maturity 104 d, flowering 19 d, HI0 0.43, WP 19, Kcb 1.1, Zmax 0.5; origin header "Default Paddy Rice, Calendar (LosBanos, 15Jan04)" | FAO `PaddyRice` crop file | UNKNOWN until diffed field by field; 7.1 -> 7.3 drift possible | canopy, biomass, yield, harvest date |
| 7 | Planting method | `PlantMethod 0` (transplanting), 2021-06-15, PlantPop 1,000,000, SeedSize 6 | transplant flag and date | TO VERIFY (day 1 and initial CC for transplants) | early canopy |
| 8 | Soil | `Paddy`: layer 1 (0.5 m) WP .32 FC .50 SAT .54 Ksat 15 mm/d; layer 2 WP .39 FC .54 SAT .55 Ksat 2 mm/d; CN 77, REW 10; 12 x 0.1 m compartments (1.2 m) | FAO `PADDY.SOL` | TO VERIFY (OSPy states it copies FAO values; depth and compartment layout unconfirmed) | percolation, ET, runoff |
| 9 | Initial soil water | both layers `SAT` (Day 4: OSPy `['SAT']` alone leaves layer 2 at 0, so two entries are required) | initial-conditions file | TO VERIFY (write an explicit saturated profile) | early season, everything |
| 10 | Field surface | bunds on, 150 mm | management file, bund height 0.15 m | value SAME-BY-CONSTRUCTION; overtopping semantics TO VERIFY | runoff, ponding |
| 11 | Initial ponding | 40 mm (synthetic project assumption) | surface-layer initial water | TO VERIFY | ponding, runoff |
| 12 | Aeration stress | off (`Aer=-1e10`, `LagAer=1e10`) | FAO paddy crop file has its own aeration parameters | TO VERIFY; if FAO applies stress this is a KNOWN DIFFERENCE for excess-water runs | yield |
| 13 | Irrigation | none (rainfed) | none | SAME-BY-CONSTRUCTION | none |
| 14 | Groundwater | none | none | TO VERIFY | percolation |
| 15 | Tile drainage | off | n/a | SAME | none |
| 16 | Fertility, salinity, weeds, mulches | not modelled / none | supported by 7.3; must be set non-limiting / none | TO VERIFY | biomass, yield |
| 17 | Harvest | season ends at maturity; harvest date = end of last simulated day; zero rows after harvest are cut | ends at maturity; day numbering may differ by one | TO VERIFY | harvest-date criterion |
| 18 | Output definitions | `ponded_water_mm` = end-of-day depth; `Tr` includes ponded-water transpiration; dry yield = biomass/100 x HI | FAO daily and season outputs | TO VERIFY per field | surface-water comparison only if definitions agree |

## Known incompatibility already identified
OSPy mirrors FAO **v7.1** (minus salinity, fertility, weeds, perennials); the oracle is **7.3**. 7.1 -> 7.3 differences are undocumented in the files
read so far, so a metric difference could not be attributed to an OSPy defect without the 7.3 release notes and source.

## Pre-declared tolerances (Day 1; not to be modified)
Yield +-10 %, biomass +-10 %, canopy cover RMSE <= 0.05, ET +-10 %, harvest date +-3 days.
