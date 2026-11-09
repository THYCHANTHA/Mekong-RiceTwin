"""Write (or --check) data/reference/cambodia_agriculture/SOURCES.json: the Day 10 source register with SHA-256 of every preserved original.

    backend/.venv/Scripts/python.exe backend/scripts/register_cambodia_sources.py [--check]

Metadata below was read from the documents themselves on 2026-11-09 (see docs/calibration/DATA_SOURCE_REGISTER.md for page/table references).
Hashes and sizes are COMPUTED from the files in raw/ (never typed). Files are downloaded from https://nis.gov.kh/... with TLS verification: the
www.nis.gov.kh host presents a certificate for nis.gov.kh only (hostname mismatch), so it was not used and certificate checks were NOT disabled.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend" / "src"))
from ricetwin.calibration.sources import DataSource, SourceFile, sha256_file  # noqa: E402

REF = ROOT / "data" / "reference" / "cambodia_agriculture"
RAW = REF / "raw"
OUT = REF / "SOURCES.json"
NIS = "https://nis.gov.kh/nis/"
NIS_TERMS = ("No licence or terms of use stated on the NIS pages; site footer: copyright NIS, Ministry of Planning, all rights reserved. Files are linked publicly "
             "without registration. Treated as: may be downloaded and cited; NOT redistributed (originals not committed).")
CAS_ATTR = "Source: National Institute of Statistics (NIS), Ministry of Planning, and Ministry of Agriculture, Forestry and Fisheries (MAFF), Cambodia Agriculture Survey"

FILES = {  # file name in raw/ -> (url, media type)
    "CAS_2024_Data_Tabulations.xlsx": (NIS + "CAS/2024/CAS_2024_Data_Tabulations.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    "CAS2024_QUESTIONNAIRE_KH.pdf": (NIS + "CAS/2024/CAS2024%20QUESTIONNAIRE_KH.pdf", "application/pdf"),
    "CAS2023_Report_2_Crop_Production_ENG.pdf": (NIS + "CAS/2023/CAS2023_Report_2_Crop_Production_ENG.pdf", "application/pdf"),
    "CAS2023_Report_1_Methodological_Reference_Document_ENG.pdf": (NIS + "CAS/2023/CAS2023_Report_1_Methodological_Reference_Document_ENG.pdf", "application/pdf"),
    "CAS2023_Statistical_Brief_ENG.pdf": (NIS + "CAS/2023/CAS2023_Statistical_Brief_ENG.pdf", "application/pdf"),
    "CAS2023_TabPlan_Final_ENG.xlsx": (NIS + "CAS/2023/CAS2023_TabPlan_Final_ENG.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    "CAS2023_Questionnaire_ENG.xlsx": (NIS + "CAS/2023/CAS2023_Questionnaire_ENG.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    "CAC2023_Main_Report_EN.pdf": ("https://nis.gov.kh/wp-content/uploads/2025/09/2-CAC2023-Main-Report_EN.pdf", "application/pdf"),
}


def files(*names: str) -> tuple[SourceFile, ...]:
    out = []
    for n in names:
        p = RAW / n
        url, media = FILES[n]
        out.append(SourceFile(file_name=n, url=url, sha256=sha256_file(p), size_bytes=p.stat().st_size,
                              retrieved_utc=datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), media_type=media))
    return tuple(out)


def sources() -> list[DataSource]:
    return [
        DataSource(
            source_id="nis_cas_2024", publisher="National Institute of Statistics (NIS), Ministry of Planning; Ministry of Agriculture, Forestry and Fisheries (MAFF); FAO technical assistance",
            dataset_name="Cambodia Agriculture Survey 2024 (CAS 2024) - Disseminated Data Tabulations and questionnaire",
            dataset_version="Tabulation workbook as downloaded 2026-11-09 (no version in file); microdata catalogue KHM-NIS-CAS-2024-v1.0 (2025-10-06)",
            publication_date="not stated in the workbook; microdata version date 2025-10-06", reference_period_start="2023-07-01", reference_period_end="2024-06-30",
            reference_period_note="Survey reference period 1 July 2023 - 30 June 2024 (catalogue and all other tables). INCONSISTENCY: the title of Table 4.a (areas, production, yield) in "
                                  "the workbook says '1 July 2022 - 30 June 2023' (the CAS 2023 period); its values differ from CAS 2023, so this is probably a carried-over label, but it is UNRESOLVED.",
            geographic_coverage="National, excluding eleven core-urban districts of Phnom Penh; published by zone and province",
            sampling_design="Two-stage stratified sample: villages (systematic PPS, allocated by rural households) then 12 agricultural households per village; 15,622 holdings interviewed (CAPI, 11-25 Dec 2024)",
            unit_of_analysis="Household agricultural holding (non-household/juridical holdings not covered)",
            rice_classification="Non-aromatic paddy, aromatic paddy, sticky paddy (separate columns)",
            season_classification="None in the tabulation: all harvests of the 12-month reference period are summed (wet and dry season together)",
            yield_definition="'Yield' = quantity harvested (tonnes) / area harvested (ha), reported in 'kg per ha harvested'; quantity is self-reported per harvest",
            measurement_units="Area: ha; quantity: tonnes; yield: kg per ha harvested; price: KHR per kg",
            moisture_basis="NOT STATED. The questionnaire asks the quantity harvested in kilograms or tons only; no moisture, drying state or measurement method",
            access_conditions=NIS_TERMS + " Microdata (PUF) is a separate product requiring registration and a confidentiality agreement; it was NOT requested or downloaded.",
            access="public_download_no_licence_stated", attribution=CAS_ATTR + " 2024 (CAS 2024), Data Tabulations.",
            landing_page="https://nis.gov.kh/en/cambodia-agriculture-survey/ ; https://nada.nis.gov.kh/index.php/catalog/47",
            files=files("CAS_2024_Data_Tabulations.xlsx", "CAS2024_QUESTIONNAIRE_KH.pdf"),
            limitations=("Self-reported, 12-month recall, interviews 5-6 months after the reference period (stated CAS limitation).",
                         "The CAS 2024 narrative report is published in Khmer only and was not reviewed; the questionnaire is Khmer only and was hashed but not translated.",
                         "Table 4.a reference-period label inconsistent (see reference_period_note)."),
        ),
        DataSource(
            source_id="nis_cas_2023", publisher="National Institute of Statistics (NIS), Ministry of Planning; Ministry of Agriculture, Forestry and Fisheries (MAFF)",
            dataset_name="Cambodia Agriculture Survey 2023 (CAS 2023) - Report 1 Methodological Reference Document, Report 2 Crop Production, Statistical Brief, Tabulation workbook, Questionnaire",
            dataset_version="Files as downloaded 2026-11-09 (no version stated)", publication_date="not stated in the files",
            reference_period_start="2022-07-01", reference_period_end="2023-06-30",
            reference_period_note="Report 1: 'The 12-month period prior to 1 July 2023 (i.e., from 1 July 2022 to 30 June 2023)'. The workbook's Table 4.a title reads '1 July 2023 - 30 June 2023' (an impossible period; label error).",
            geographic_coverage="National except six districts of Phnom Penh, one in Preah Sihanouk and one in Siem Reap (core urban); reports at national and zone level, provinces in the workbook",
            sampling_design="Two-stage stratified: EAs from the 2019 census frame, agricultural households as secondary units (CAS 2021 sample re-used); 15,323 households; interviews Nov-Dec 2023",
            unit_of_analysis="Household agricultural holding (juridical holdings excluded in 2023)",
            rice_classification="Non-aromatic, aromatic and glutinous (sticky) paddy, reported separately",
            season_classification="None: harvests of the 12-month reference period summed (the questionnaire records planting and harvest month per harvest, but the tabulations do not split seasons)",
            yield_definition="Average production per harvested hectare (kg/ha) = quantity harvested / area harvested; self-reported (questionnaire S4_Q15-S4_Q19)",
            measurement_units="Area: hectares, ares or m2 as reported, standardised to ha; quantity: kilograms or tons as reported; yield: kg per ha harvested",
            moisture_basis="NOT STATED anywhere in the methodology, report or questionnaire",
            access_conditions=NIS_TERMS, access="public_download_no_licence_stated", attribution=CAS_ATTR + " 2023 (CAS 2023).",
            landing_page="https://nis.gov.kh/en/cambodia-agriculture-survey/",
            files=files("CAS2023_Report_1_Methodological_Reference_Document_ENG.pdf", "CAS2023_Report_2_Crop_Production_ENG.pdf", "CAS2023_Statistical_Brief_ENG.pdf",
                        "CAS2023_TabPlan_Final_ENG.xlsx", "CAS2023_Questionnaire_ENG.xlsx"),
            limitations=("Report states household-sector coverage only, so totals and yields 'may differ from other data sources'.",
                         "Non-aromatic quantity: report text 6.18 million tonnes vs workbook 6,117,338 t (yield 3,140 kg/ha in both).",
                         "The Statistical Brief PDF is image-only (no extractable text); it was hashed but not text-searched."),
        ),
        DataSource(
            source_id="nis_cac_2023", publisher="National Institute of Statistics (NIS), Ministry of Planning",
            dataset_name="Census of Agriculture of Cambodia 2023 (CAC 2023) - Main Report (English)", dataset_version="File as downloaded 2026-11-09 (uploaded 2025-09)",
            publication_date="not stated in the extracted text; USDA GAIN CB2025-0006 cites 'released May 2025'",
            reference_period_start="2022-04-01", reference_period_end="2023-03-31",
            reference_period_note="Section 9.5: 'the past twelve months before 01 April 2023 (from 01 April 2022 to 31 March 2023)'; enumeration 11 April - 15 May 2023",
            geographic_coverage="National, complete enumeration of household and non-household holdings (crop tables reported for household holdings)",
            sampling_design="Census (complete enumeration), direct interviews with an adult household member",
            unit_of_analysis="Agricultural holding", rice_classification="Non-aromatic, aromatic, sticky rice (Table 4.1)",
            season_classification="None in Table 4.1 (12-month reference period)",
            yield_definition="Production (metric tonne) / area harvested; Table 4.1 yield in metric tonne/ha with one decimal",
            measurement_units="ha; metric tonne; t/ha (one decimal)", moisture_basis="NOT STATED",
            access_conditions="Public download from nis.gov.kh; no licence stated; footer 'all rights reserved'. Some links on the census page are mislabelled (EN statistical release points to an .xls tabulation plan).",
            access="public_download_no_licence_stated", attribution="Source: NIS-MoP, Census of Agriculture Cambodia, 2023.",
            landing_page="https://nis.gov.kh/en/census-of-agriculture-of-cambodia/", files=files("CAC2023_Main_Report_EN.pdf"),
            limitations=("Province-level rice yield from the census was not extracted (the tabulation file was not processed on Day 10).",
                         "One-decimal yields (3.4, 3.0 t/ha) limit precision."),
        ),
        DataSource(
            source_id="usda_fas_gain_cb2025_0006", publisher="USDA Foreign Agricultural Service, Post Phnom Penh",
            dataset_name="Grain and Feed Update, Cambodia, report CB2025-0006", dataset_version="December 17, 2025",
            publication_date="2025-12-17", reference_period_start=None, reference_period_end=None,
            reference_period_note="Marketing years 2023/24 - 2025/26 (MY 2024/25 = 2025 wet season + 2024-25 dry season)",
            geographic_coverage="National", sampling_design="Not a survey: MAFF figures and USDA Post estimates",
            unit_of_analysis="Country", rice_classification="All rice (non-fragrant / fragrant shares given separately, not their yields)",
            season_classification="Wet season and dry season rows (Table 1)",
            yield_definition="Yield (Rough) MT/HA; production also given milled-equivalent (milling rate 0.61)",
            measurement_units="THA, MT/HA, TMT", moisture_basis="NOT STATED (rough-rice basis)",
            access_conditions="Public report ('Required Report: Public Distribution'); assessments of USDA staff, 'not necessarily statements of official U.S. government policy'. Not redistributed here.",
            access="public_report_secondary_source", attribution="USDA FAS GAIN report CB2025-0006, Grain and Feed Update, Cambodia (17 Dec 2025).",
            landing_page="https://apps.fas.usda.gov/newgainapi/api/Report/DownloadReportByFileName?fileName=Grain+and+Feed+Update_Phnom+Penh_Cambodia_CB2025-0006",
            files=(), limitations=("Secondary source (MAFF + Post estimates); internal inconsistency: text says wet-season yield 'expected to reach 4.4 tons per hectare' while Table 1 gives 3.40 (MY 2024/25).",
                                   "PDF retrieved through the research fetch tool, SHA-256 6c0eaf28fdb6470d92564411b54dd40defe623a5872e07d3dfc0b2cfdc5b6ee0 (copy not preserved in raw/)."),
        ),
        DataSource(
            source_id="fao_aquacrop_manual_ch1_v73", publisher="FAO (Raes, Steduto, Hsiao, Fereres)",
            dataset_name="AquaCrop Version 7.3 Reference Manual, Chapter 1", dataset_version="7.3 (file dated July 2026)", publication_date="July 2026 (as printed)",
            reference_period_start=None, reference_period_end=None, reference_period_note="n/a (method reference)",
            geographic_coverage="n/a", sampling_design="n/a", unit_of_analysis="n/a", rice_classification="n/a", season_classification="n/a",
            yield_definition="Y = B x HI; WP* normalised for ETo and CO2", measurement_units="g/m2",
            moisture_basis="n/a", access_conditions="Public FAO document; cited only.", access="public_report_secondary_source",
            attribution="Raes D., Steduto P., Hsiao T.C., Fereres E. AquaCrop Version 7.3 Reference Manual, Chapter 1. FAO.",
            landing_page="https://www.fao.org/docs/aquacroplibraries/default-document-library/chapter1aquacropv73.pdf", files=(),
            limitations=("Used only for the statement that C3 crops have WP* of about 15 to 20 g/m2 (SHA-256 of the copy read: 853746020b94dd490f1d38adc6da198f9dc2e74d3727711654379ad68938678c).",),
        ),
    ]


def render() -> str:
    body = {"register_version": 1, "generated_by": "backend/scripts/register_cambodia_sources.py",
            "policy": "Originals are preserved in raw/ (git-ignored) and never overwritten or redistributed; this file holds metadata and SHA-256 only.",
            "sources": [json.loads(s.model_dump_json()) for s in sources()]}
    return json.dumps(body, indent=1, ensure_ascii=False) + "\n"


def _stable(text: str) -> str:
    d = json.loads(text)
    for s in d["sources"]:
        for f in s["files"]:
            f.pop("retrieved_utc", None)
    return json.dumps(d, sort_keys=True)


if __name__ == "__main__":
    text = render()
    if "--check" in sys.argv:
        ok = OUT.exists() and _stable(OUT.read_text(encoding="utf-8")) == _stable(text)
        print("source register matches the preserved originals:", ok)
        raise SystemExit(0 if ok else 1)
    OUT.write_text(text, encoding="utf-8", newline="\n")
    print("written", OUT)
