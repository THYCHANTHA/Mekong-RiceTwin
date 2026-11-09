# Transformation record: `data/processed/cambodia_agriculture/`

Generator: `backend/scripts/ingest_cambodia_agriculture.py` (code: `backend/src/ricetwin/calibration/ingest.py`, `comparability.py`). The gate runs it with `--check`
(a rebuild must reproduce these files byte for byte).

Inputs (preserved originals, git-ignored, SHA-256 in `data/reference/cambodia_agriculture/SOURCES.json`; verified before use, the build stops if any differs):
`CAS2023_TabPlan_Final_ENG.xlsx` (CAS 2023) and `CAS_2024_Data_Tabulations.xlsx` (CAS 2024), sheet `CropProdInput`, Table 4.a.

Steps:
1. Locate Table 4.a by its title and the unit row containing "kg per ha harvested" (no fixed row numbers).
2. Find the Non-aromatic / Aromatic / Sticky paddy column groups by their header labels; inside each, the columns "Area planted", "Area harvested",
   "Quantity harvested", "Yield"; verify their unit labels (ha, ha, Tonnes, kg per ha harvested) - any other unit stops the build.
3. Keep the "Total" row (parcel + homelot) of Cambodia, the 4 zones and the 25 provinces; names validated against the official list (explicit aliases only).
4. Convert units: yield kg/ha -> t/ha (x 0.001); areas and quantities unchanged (ha, t). Also compute quantity / area harvested as a consistency check.
5. Nothing is interpolated, smoothed or filled. A cell the source did not publish stays empty and is listed in `quality_report.json` as MISSING_VALUE.
6. Quality checks: duplicate geography/rice rows, unknown geography, harvested > planted area, published yield vs quantity/area (beyond the 10 kg/ha rounding),
   table-title reference period vs the survey reference period. Result: 0 duplicates, 0 unknown names, 0 yield inconsistencies; both tables have a
   REFERENCE_PERIOD_LABEL_MISMATCH (see `docs/calibration/DATA_GAP_REGISTER.md` G-4).
7. Attach to every record: source id, file name and SHA-256, cell reference, rice type, `season = agricultural_year_all_seasons`, `yield_basis = paddy_as_reported`,
   `moisture_basis = unknown`, the survey reference period, `data_status = OFFICIAL_PUBLISHED_STATISTIC`.
8. `comparability_assessment.json`: executes the documented Day 4 baseline (its result hash must equal the registered baseline) and assesses it against national,
   Prey Veng, aromatic, seasonal and milled references with the rules of `comparability.py`.

These are derived aggregate statistics quoted with attribution ("Source: National Institute of Statistics (NIS), Ministry of Planning, and Ministry of Agriculture,
Forestry and Fisheries (MAFF), Cambodia Agriculture Survey 2023 / 2024"). They are NOT field observations and NOT usable for calibration.
