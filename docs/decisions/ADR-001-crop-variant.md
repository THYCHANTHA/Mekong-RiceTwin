# ADR-001 - Default crop variant: PaddyRice (calendar days) vs PaddyRiceGDD (thermal time)

Date: 2026-11-08 (Day 4). Status: accepted as the default for Days 5-10; revisit on Day 16.

## Decision
`PaddyRice` (calendar-day phenology) is the default engine crop. `PaddyRiceGDD` stays selectable and is run in every comparison.

## It was not chosen because its yield is higher
Under identical weather, soil, bunds, initial water and CO2 the calendar crop gives 7.32 t/ha and the thermal crop 6.98 t/ha (2021
baseline): the default is the one with the *higher* yield, but yield was not the criterion. The gap (4.7 %) is far smaller than the unknown
calibration error (the uncalibrated yields are about twice the Cambodian national average), so yield cannot discriminate between them.

## Reasons
1. **Directly specified parameters.** The FAO crop file this engine copies is headed "Default Paddy Rice, Calendar (LosBanos, 15Jan04)": the
   calendar-day parameters (CGC 0.12257 d-1, CDC 0.0933 d-1, stage lengths in days) are the primary calibration; the thermal-time set is a
   conversion of it (per-GDD coefficients 0.007004 / 0.005003).
2. **Stable timeline for a connected simulation.** A fixed 104-day season makes the day index, timeline slider and 3D growth stages stable
   across scenarios and years; with thermal time the length moves with temperature (98-100 days in the four warning-free years).
3. **Evidence available.** The only external reference shipped with the engine (Windows AquaCrop 6.1, Hyderabad) was reproduced for runoff and
   drainage and, at season level, to a mean 2.9 % in yield with the calendar crop; the thermal crop gave 121- and 116-day seasons in the first two
   Hyderabad years (the engine then failed on the third with an IndexError), versus 92-102 days in the reference. Neither is a validation (the
   reference crop file is unpublished).

## Consequences / what would change this
* Thermal time responds to temperature, which matters for the planned temperature-offset control (Day 13). If observed Cambodian phenology
  (days to flowering / maturity for a named cultivar) becomes available, the choice must be re-made against it, and neither built-in crop
  represents photoperiod-sensitive wet-season cultivars.
* No observed Cambodian phenology exists in this project; the choice is therefore a documented engineering default, not a finding.
