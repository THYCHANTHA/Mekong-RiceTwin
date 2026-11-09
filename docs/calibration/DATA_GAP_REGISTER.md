# Data gap register (Day 10, gate G9)

| # | Gap | Consequence | What would close it | Owner |
|---|---|---|---|---|
| G-1 | **No field observations** (yield, phenology, canopy, biomass, ponding, irrigation) for the study site or any Cambodian field | **No calibration and no field validation are possible**; status stays PROVISIONAL - NOT LOCALLY CALIBRATED | a field campaign using `data/templates/field_observations/` (crop cuts with moisture, dated phenology, canopy photos, ponding gauge) over >= 2 seasons and several fields | user / partners (MAFF, CARDI, university) |
| G-2 | No moisture basis in CAS / census / USDA yields | official yields cannot be put on the model's dry-matter basis; only a 12-14 % screening range | NIS/MAFF methodological note, or a survey that records moisture | NIS / MAFF |
| G-3 | No season split in the CAS / census tabulations | wet- and dry-season yields are mixed in every provincial figure | CAS microdata (per-harvest planting/harvest months) under a data-use agreement, or MAFF seasonal statistics by province | user (request), NIS |
| G-4 | CAS 2024 Table 4.a reference-period label (2022-23) contradicts the survey period (2023-24); CAS 2023 label is impossible (2023-07..2023-06) | the year of the figures carries a documented ambiguity | confirmation from NIS | NIS |
| G-5 | CAS 2023 non-aromatic quantity: report 6.18 Mt vs workbook 6.12 Mt | minor; yields agree (3,140 kg/ha) | NIS errata | NIS |
| G-6 | Whether the AquaCrop rice harvest index refers to rough (husked) grain is not stated in the installed package | the paddy-vs-model basis is assumed, not verified | FAO AquaCrop rice crop-file documentation / authors | project |
| G-7 | Literature ranges for HI0, CCx, CGC, CDC, Kcb, Zmax, p_up2 for Cambodian varieties were not verified | sensitivity windows are exploratory, not physically bounded by sources | literature review (IRRI, CARDI, AquaCrop rice calibrations in the Mekong) | project |
| G-8 | With MaturityCD = 110 the engine ended the season at day 105 and returned the baseline yield exactly | longer maturity alone has no effect here; mechanism not yet confirmed in the source (likely full canopy decline) | read `check_if_model_is_finished` / canopy decline code | project |
| G-9 | Aromatic and sticky rice have no crop representation | aromatic statistics are NOT comparable; a large share of Cambodian rice is outside the model | a crop file for photoperiod-sensitive aromatic rice, calibrated with Level 3 data | project |
| G-10 | FAO 7.3 oracle (G4) blocked: written permission not in the repository | no cross-implementation validation | store the FAO reply in `docs/validation/permission/` | user |
| G-11 | AquaCrop-OSPy licence discrepancy (MIT metadata vs Apache-2.0 file) | local execution only | upstream clarification | user / upstream |
| G-12 | Census 2023 province tables, CAS 2024 report (Khmer) and CAS 2023 Statistical Brief (image PDF) not processed | provincial census yields not in the register | process the census tabulation; Khmer reading | project |
| G-13 | CAS 2024 microdata not obtained (PUF, registration and confidentiality agreement) | no holding-level distribution or season split | formal request under NIS terms | user |
