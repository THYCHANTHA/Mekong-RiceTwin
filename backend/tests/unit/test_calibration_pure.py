"""Day 10 (G9): the calibration and validation FOUNDATION (infrastructure only). Fixtures in this file are SYNTHETIC and labelled so: they test software
behaviour, they are NOT evidence of Cambodian agricultural performance. No field observation exists; none is invented here."""
from __future__ import annotations

import json
import math
import zipfile
from datetime import date, timedelta
from pathlib import Path

import pytest
from pydantic import ValidationError

from ricetwin.calibration import classify, comparability, geography, ingest, metrics, observations as ob, split, units
from ricetwin.calibration.sources import DataSource, RegistrationError, SourceFile, load_register, preserve_original, sha256_file, verify_files
from ricetwin.calibration.xlsx import Workbook, WorkbookError

SYNTHETIC = "SYNTHETIC TEST FIXTURE - not Cambodian data"


# ---------------------------------------------------------------------------------------------------------------- units
def test_yield_area_mass_units_and_rejections():
    assert units.yield_to_t_ha(3200, "kg per ha harvested") == pytest.approx(3.2)
    assert units.yield_to_t_ha(3.4, "metric tonne/ha") == 3.4 and units.yield_to_t_ha(732.3, "g/m2") == pytest.approx(7.323)
    assert units.area_to_ha(50, "ares") == 0.5 and units.area_to_ha(10_000, "m2") == 1.0 and units.area_to_ha(2.95, "THA") == 2950.0
    assert units.mass_to_t(1500, "kg") == 1.5 and units.mass_to_t(9.588, "TMT") == pytest.approx(9588.0)
    for bad in ("bushels/acre", "kg", "", "t/acre"):
        with pytest.raises(units.UnitError, match="unknown"):
            units.yield_to_t_ha(1.0, bad)
    for v in (-1.0, math.nan, math.inf, True, "3"):
        with pytest.raises(units.UnitError):
            units.yield_to_t_ha(v, "t/ha")


def test_moisture_conversion_conserves_dry_matter_and_refuses_unknown_basis():
    dry = 7.322825
    at14 = units.convert_moisture(dry, 0.0, 14.0)
    assert at14 == pytest.approx(dry / 0.86) and at14 * (1 - 0.14) == pytest.approx(dry)  # dry matter conserved
    assert units.convert_moisture(units.convert_moisture(5.0, 14.0, 10.0), 10.0, 14.0) == pytest.approx(5.0)  # round trip
    assert units.convert_moisture(dry, 0.0, 10.0) == pytest.approx(dry / 0.9)  # = the engine's FreshYield rule (YldWC = 90)
    for a, b in ((None, 14.0), (0.0, None)):
        with pytest.raises(units.UnitError, match="BOTH"):
            units.convert_moisture(5.0, a, b)
    with pytest.raises(units.UnitError):
        units.convert_moisture(5.0, 0.0, 100.0)
    lo, hi = units.moisture_range(dry, 0.0, 12.0, 14.0)
    assert lo < hi and lo == pytest.approx(dry / 0.88)


# ---------------------------------------------------------------------------------------------------------------- classification
@pytest.mark.parametrize("label,kind", [("Non-aromatic paddy", "non_aromatic_paddy"), ("Non-aromatic paddy (1)", "non_aromatic_paddy"), ("non aromatic rice", "non_aromatic_paddy"),
                                        ("Aromatic Paddy", "aromatic_paddy"), ("Fragrant rice", "aromatic_paddy"), ("Sticky paddy", "sticky_paddy"), ("Glutinous rice", "sticky_paddy")])
def test_rice_type_classification(label, kind):
    assert classify.classify_rice_type(label) == kind


@pytest.mark.parametrize("label", ["Rice", "Paddy", "Maize", "Milled rice", ""])
def test_unclassifiable_rice_labels_are_rejected_not_merged(label):
    with pytest.raises(classify.ClassificationError):
        classify.classify_rice_type(label)


def test_yield_basis_and_season_classification():
    c = classify.classify_yield_basis
    assert c("Milled production") == "milled_rice" and c("Yield (Rough)") == "paddy_rough_rice" and c("DryYield") == "dry_matter_0pct_moisture"
    assert c("Quantity harvested") == "paddy_as_reported" and c("grain at 14 % moisture") == "grain_at_stated_moisture"
    with pytest.raises(classify.ClassificationError):
        c("tonnes")
    s = classify.classify_season
    assert s("Wet season") == "wet_season" and s("rainy season") == "wet_season" and s("Dry season") == "dry_season"
    assert s("12-month reference period") == "agricultural_year_all_seasons"
    with pytest.raises(classify.ClassificationError):
        s("2024")


# ---------------------------------------------------------------------------------------------------------------- geography
def test_geography_validation():
    assert len(geography.PROVINCES) == 25 and len(set(geography.PROVINCES)) == 25
    assert geography.level_of("Cambodia") == "country" and geography.level_of("Plain Zone") == "zone" and geography.level_of("Prey Veng") == "province"
    assert geography.canonical("Siemreap") == "Siem Reap" and geography.validate_province(" Prey  Veng ") == "Prey Veng"
    for bad in ("Ho Chi Minh", "Prey Veng District", "Plain"):
        with pytest.raises(geography.GeographyError):
            geography.level_of(bad)
    with pytest.raises(geography.GeographyError):
        geography.validate_province("Plain Zone")
    assert geography.STUDY_SITE["province"] in geography.PROVINCES


# ---------------------------------------------------------------------------------------------------------------- source files and hashing
def test_sha256_and_write_once_preservation(tmp_path):
    a = tmp_path / "dl" / "table.xlsx"
    a.parent.mkdir()
    a.write_bytes(b"SYNTHETIC original v1")
    raw = tmp_path / "raw"
    p = preserve_original(a, raw)
    import hashlib
    assert sha256_file(p) == sha256_file(a) == hashlib.sha256(b"SYNTHETIC original v1").hexdigest()  # independent hash
    assert preserve_original(a, raw) == p  # identical content: accepted (idempotent)
    a.write_bytes(b"SYNTHETIC original v2 - a newer publication")
    with pytest.raises(RegistrationError, match="refusing to overwrite"):
        preserve_original(a, raw)
    assert p.read_bytes() == b"SYNTHETIC original v1"  # the original was not touched


def _source(**kw) -> DataSource:
    base = dict(source_id="synthetic_src", publisher=SYNTHETIC, dataset_name=SYNTHETIC, dataset_version="0", publication_date="n/a", reference_period_start="2023-07-01",
                reference_period_end="2024-06-30", reference_period_note=SYNTHETIC, geographic_coverage="n/a", sampling_design="n/a", unit_of_analysis="n/a",
                rice_classification="n/a", season_classification="n/a", yield_definition="n/a", measurement_units="n/a", moisture_basis="NOT STATED",
                access_conditions="n/a", access="public_download_no_licence_stated", attribution=SYNTHETIC, landing_page="n/a")
    return DataSource(**(base | kw))


def test_source_metadata_validation_and_file_verification(tmp_path):
    with pytest.raises(ValidationError):
        _source(reference_period_start="2024-07-01", reference_period_end="2024-06-30")
    with pytest.raises(ValidationError):
        _source(unknown_field=1)
    with pytest.raises(ValidationError):
        SourceFile(file_name="x", url="u", sha256="not-a-hash", size_bytes=1, retrieved_utc="t", media_type="m")
    f = tmp_path / "f.bin"
    f.write_bytes(b"SYNTHETIC")
    s = _source(files=(SourceFile(file_name="f.bin", url="u", sha256=sha256_file(f), size_bytes=9, retrieved_utc="t", media_type="m"),))
    assert verify_files(s, tmp_path) == []
    f.write_bytes(b"SYNTHETIX")
    assert "differs" in verify_files(s, tmp_path)[0]
    f.unlink()
    assert "not present" in verify_files(s, tmp_path)[0]


def test_the_committed_register_is_complete_and_honest():
    reg = load_register(Path(__file__).resolve().parents[3] / "data" / "reference" / "cambodia_agriculture" / "SOURCES.json")
    ids = {s.source_id for s in reg}
    assert {"nis_cas_2024", "nis_cas_2023", "nis_cac_2023", "usda_fas_gain_cb2025_0006"} <= ids
    for s in reg:
        assert s.moisture_basis and s.access_conditions and s.attribution and s.yield_definition
        assert all(not f.committed_to_repository for f in s.files)  # originals are never redistributed
    cas24 = next(s for s in reg if s.source_id == "nis_cas_2024")
    assert "NOT STATED" in cas24.moisture_basis and "UNRESOLVED" in cas24.reference_period_note and "None in the tabulation" in cas24.season_classification
    assert "NOT requested" in cas24.access_conditions  # restricted microdata was not obtained


# ---------------------------------------------------------------------------------------------------------------- ingestion on a SYNTHETIC workbook
def _xlsx(path: Path, rows: dict[int, dict[str, str | float]]) -> Path:
    """Build a minimal .xlsx with one sheet 'CropProdInput' (inline strings). SYNTHETIC: numbers are invented for software testing only."""
    def cell(ref, v):
        if isinstance(v, (int, float)):
            return f'<c r="{ref}"><v>{v}</v></c>'
        esc = str(v).replace("&", "&amp;").replace("<", "&lt;")
        return f'<c r="{ref}" t="inlineStr"><is><t>{esc}</t></is></c>'
    body = "".join(f'<row r="{r}">' + "".join(cell(f"{c}{r}", v) for c, v in cells.items()) + "</row>" for r, cells in sorted(rows.items()))
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("xl/workbook.xml", f'<workbook {ns}><sheets><sheet name="CropProdInput" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {ns}><sheetData>{body}</sheetData></worksheet>')
    return path


def _table(rows_extra: dict[int, dict] | None = None, title="Table 4.a: Temporary Crops (SYNTHETIC), Zone/Province name, 1 July 2023 - 30 June 2024") -> dict[int, dict]:
    head = {
        1: {"A": SYNTHETIC},
        5: {"A": title},
        6: {"A": "Zone/Province Level", "B": "Parcel/Homelot", "C": "Non-aromatic paddy", "H": "Aromatic paddy", "M": "Sticky paddy", "R": "Maize"},
        7: {"C": "Total # of holdings reporting crop", "D": "Area planted", "E": "Area harvested", "F": "Quantity harvested", "G": "Yield",
            "I": "Area planted", "J": "Area harvested", "K": "Quantity harvested", "L": "Yield", "N": "Area planted", "O": "Area harvested", "P": "Quantity harvested", "Q": "Yield",
            "S": "Area planted"},
        8: {"D": " ha ", "E": " ha ", "F": "Tonnes", "G": "kg per ha harvested", "I": " ha ", "J": " ha ", "K": "Tonnes", "L": "kg per ha harvested",
            "N": " ha ", "O": " ha ", "P": "Tonnes", "Q": "kg per ha harvested", "S": " ha "},
        9: {"A": "Cambodia", "B": "Parcel", "D": 90, "E": 90, "F": 270, "G": 3000},
        10: {"B": "Total", "D": 100, "E": 100, "F": 300, "G": 3000, "I": 50, "J": 50, "K": 100, "L": 2000},
        11: {"A": "Prey Veng", "B": "Total", "D": 20, "E": 20, "F": 80, "G": 4000, "I": 5, "J": 6, "K": 10, "L": 1700},
        12: {"A": "Siemreap", "B": "Total", "D": 30, "E": 30, "F": 60, "G": 2000},
    }
    head.update(rows_extra or {})
    head[max(head) + 1] = {"A": "Source: SYNTHETIC"}
    return head


def test_ingest_locates_columns_by_label_classifies_and_reports_quality(tmp_path):
    r = ingest.ingest_cas_table_4a(_xlsx(tmp_path / "syn.xlsx", _table()), _source())
    by = {(x.geography, x.rice_type): x for x in r.records}
    assert len(r.records) == 9  # 3 geographies x 3 paddy types (maize ignored); only 'Total' rows
    n = by[("Cambodia", "non_aromatic_paddy")]
    assert (n.area_harvested_ha, n.quantity_paddy_t, n.yield_published_t_ha, n.yield_from_quantity_t_ha) == (100, 300, 3.0, 3.0)
    assert n.yield_basis == "paddy_as_reported" and n.moisture_basis == "unknown" and n.season == "agricultural_year_all_seasons" and "CropProdInput!10" in n.cell_reference
    assert by[("Siem Reap", "non_aromatic_paddy")].geography_level == "province"  # alias mapped explicitly
    sticky = by[("Cambodia", "sticky_paddy")]
    assert sticky.yield_published_t_ha is None and sticky.area_planted_ha is None  # missing stays missing, not 0, not interpolated
    codes = [(i.code, i.where) for i in r.issues]
    assert any(c == "MISSING_VALUE" for c, _ in codes)
    assert any(i.code == "HARVESTED_EXCEEDS_PLANTED" and "Prey Veng" in i.message for i in r.issues)  # aromatic 6 ha harvested > 5 planted
    assert any(i.code == "YIELD_INCONSISTENT" and "Prey Veng / aromatic" in i.message for i in r.issues)  # 10 t / 6 ha = 1,667 vs 1,700 published
    assert sum(i.code == "PROVINCE_ABSENT" for i in r.issues) == 23
    assert not any(i.code == "REFERENCE_PERIOD_LABEL_MISMATCH" for i in r.issues)


def test_ingest_flags_duplicates_unknown_geography_and_period_mismatch(tmp_path):
    extra = {12: {"A": "Prey Veng", "B": "Total", "D": 1, "E": 1, "F": 1, "G": 1000}, 13: {"A": "Atlantis", "B": "Total", "D": 1}}
    r = ingest.ingest_cas_table_4a(_xlsx(tmp_path / "d.xlsx", _table(extra, title="Table 4.a: SYNTHETIC, 1 July 2022 - 30 June 2023")), _source())
    assert any(i.code == "DUPLICATE" and i.severity == "error" for i in r.issues)
    assert sum(1 for x in r.records if x.geography == "Prey Veng") == 3  # the duplicate is not ingested
    assert any(i.code == "UNKNOWN_GEOGRAPHY" for i in r.issues)
    mm = [i for i in r.issues if i.code == "REFERENCE_PERIOD_LABEL_MISMATCH"]
    assert mm and "2022-07-01..2023-06-30" in mm[0].message
    r2 = ingest.ingest_cas_table_4a(_xlsx(tmp_path / "e.xlsx", _table(title="Table 4.a: SYNTHETIC, 1 July 2023 - 30 June 2023")), _source(reference_period_start="2022-07-01", reference_period_end="2023-06-30"))
    assert any("impossible period" in i.message for i in r2.issues)


def test_ingest_refuses_unreadable_or_mislabelled_tables(tmp_path):
    t = _table()
    t[8]["G"] = "bushels"
    with pytest.raises(ingest.IngestError, match="unit"):
        ingest.ingest_cas_table_4a(_xlsx(tmp_path / "u.xlsx", t), _source())
    t = _table()
    del t[10]
    t[11]["A"] = "Prey Veng"
    with pytest.raises(ingest.IngestError, match="national"):
        ingest.ingest_cas_table_4a(_xlsx(tmp_path / "n.xlsx", t), _source())
    (tmp_path / "bad.xlsx").write_bytes(b"not a zip")
    with pytest.raises(WorkbookError):
        Workbook(tmp_path / "bad.xlsx")
    assert ingest.parse_period("x, 1 July 2023 - 30 June 2024") == (date(2023, 7, 1), date(2024, 6, 30)) and ingest.parse_period("no period") is None


# ---------------------------------------------------------------------------------------------------------------- comparability rules
MODEL = comparability.ModelOutput(description=SYNTHETIC, value_t_ha=7.0, geography="Prey Veng point", weather_year=2021)


def ref(**kw):
    base = dict(reference_id="r", source_id="s", description=SYNTHETIC, value_t_ha=3.5, rice_type="non_aromatic_paddy", season="agricultural_year_all_seasons",
                yield_basis="paddy_as_reported", moisture_pct=None, geography="Prey Veng", geography_level="province", period="p", statistic_type="official_survey_self_reported")
    return comparability.Reference(**(base | kw))


def test_comparability_labels_follow_the_rules():
    a = comparability.assess(ref(), MODEL)
    assert a.label == "PARTIALLY_COMPARABLE" and a.usable_for_calibration is False and "screening" in a.use
    lo, hi = a.model_at_reference_basis_t_ha
    assert lo == pytest.approx(7.0 / 0.88) and hi == pytest.approx(7.0 / 0.86) and a.ratio_model_to_reference[0] == pytest.approx(lo / 3.5)
    for kw, blocking in ((dict(rice_type="aromatic_paddy"), "rice type"), (dict(rice_type="sticky_paddy"), "rice type"), (dict(season="dry_season"), "season"),
                         (dict(yield_basis="milled_rice"), "yield basis"), (dict(geography="Takeo"), "geography")):
        b = comparability.assess(ref(**kw), MODEL)
        assert b.label == "NOT_COMPARABLE" and blocking in [d.name for d in b.dimensions if d.status == "blocking"], kw
        assert b.ratio_model_to_reference is None and b.model_at_reference_basis_t_ha is None  # no number for a forbidden comparison
    stated = comparability.assess(ref(moisture_pct=14.0), MODEL)
    assert stated.model_at_reference_basis_t_ha == (pytest.approx(7.0 / 0.86), pytest.approx(7.0 / 0.86))
    assert stated.label == "PARTIALLY_COMPARABLE"  # moisture known is not enough: season, type, geography, period still differ
    nat = comparability.assess(ref(geography="Cambodia", geography_level="country"), MODEL)
    assert nat.label == "PARTIALLY_COMPARABLE" and "screening" in [d for d in nat.dimensions if d.name == "geography"][0].reason


# ---------------------------------------------------------------------------------------------------------------- field observation contract
P = ob.Provenance(observer_pseudonym="OBS-A001", observation_date=date(2026, 10, 1), measurement_method="SYNTHETIC test fixture", data_source="field_measurement", synthetic=True)
SITE = ob.FieldSite(field_id="FLD-0001", province="Prey Veng", district="Svay Antor", commune="Angkor Tret", field_area_ha=1.0)
CROP = ob.Crop(rice_type="non_aromatic", variety="SYNTHETIC-VARIETY", seed_source="unknown", planting_method="transplanted", growing_season="wet_season",
               planting_date=date(2026, 6, 1), transplanting_date=date(2026, 6, 25), harvest_date=date(2026, 9, 30))
HARVEST = ob.Harvest(harvest_date=date(2026, 9, 30), harvested_area_m2=100.0, paddy_grain_weight_kg=40.0, moisture_pct=20.0, moisture_method="grain_moisture_meter",
                     measurement_method="crop_cut", crop_cut_sample_count=3)


def obs(**kw):
    base = dict(observation_id="OBS-0001", farm_pseudonym="FRM-0001", season_id="2026-WS", field=SITE, crop=CROP, harvest=HARVEST, provenance=P)
    return ob.FieldSeasonObservation(**(base | kw))


def test_observation_contract_accepts_a_complete_record_and_converts_harvest_moisture():
    o = obs()
    assert o.provenance.synthetic is True  # this fixture can never be evidence
    assert o.harvest.yield_t_ha_at_measured_moisture == pytest.approx(4.0)  # 40 kg on 100 m2
    assert o.harvest.yield_t_ha_at(14.0) == pytest.approx(4.0 * 0.80 / 0.86)
    json.loads(o.model_dump_json())


def test_observation_contract_rejects_bad_records():
    with pytest.raises(ValidationError):  # missing harvest moisture
        ob.Harvest(harvest_date=date(2026, 9, 30), harvested_area_m2=100.0, paddy_grain_weight_kg=40.0, moisture_method="oven_dry", measurement_method="crop_cut", crop_cut_sample_count=1)
    with pytest.raises(ValidationError, match="crop-cut"):
        HARVEST.model_copy(update={}).__class__(**(HARVEST.model_dump() | {"crop_cut_sample_count": None}))
    with pytest.raises(ValidationError):  # personal identifier pattern
        ob.Provenance(observer_pseudonym="Sok Dara", observation_date=date(2026, 1, 1), measurement_method="m", data_source="farmer_recall")
    with pytest.raises(ValidationError):  # unknown province
        ob.FieldSite(field_id="FLD-0002", province="Bangkok", district="d1", commune="c1", field_area_ha=1)
    with pytest.raises(ValidationError):  # coordinate outside Cambodia (swapped lat/lon)
        ob.ProtectedCoordinates(latitude=105.4, longitude=11.5)
    with pytest.raises(ValidationError):  # invalid unit/quantity: negative rain, ponding beyond range, unknown field
        ob.WeatherDay(date=date(2026, 7, 1), rainfall_mm=-1, source="weather_station")
    with pytest.raises(ValidationError):
        ob.WaterObservation(date=date(2026, 7, 1), ponding_depth_mm=5000, method="ruler")
    with pytest.raises(ValidationError):
        ob.WaterObservation(date=date(2026, 7, 1), ponding_depth_mm_inches=5, method="ruler")
    with pytest.raises(ValidationError, match="depth"):
        ob.WaterObservation(date=date(2026, 7, 1), soil_moisture_m3_m3=0.3, method="TDR")
    with pytest.raises(ValidationError, match="transplanting"):
        CROP.__class__(**(CROP.model_dump() | {"transplanting_date": None}))
    with pytest.raises(ValidationError, match="season_id"):
        obs(season_id="2026-DS")
    with pytest.raises(ValidationError, match="missing"):
        obs(harvest=None)
    obs(harvest=None, missing=(ob.MissingData(item="harvest", reason="not_measured"),))  # declared missing is fine
    with pytest.raises(ValidationError, match="outside the season"):
        obs(irrigation=(ob.IrrigationEventObs(date=date(2026, 5, 1), amount_mm=20, amount_method="farmer_estimate"),))
    with pytest.raises(ValidationError, match="duplicate"):
        obs(water=(ob.WaterObservation(date=date(2026, 7, 1), ponding_depth_mm=40, method="ruler"),) * 2)
    with pytest.raises(ValidationError, match="larger than the field"):
        obs(harvest=HARVEST.__class__(**(HARVEST.model_dump() | {"harvested_area_m2": 20_000})))


def test_blank_template_contains_no_values():
    import importlib.util

    spec = importlib.util.spec_from_file_location("tmpl", Path(__file__).resolve().parents[2] / "scripts" / "export_observation_template.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    files = m.build()
    t = json.loads(files["field_observation_template.json"])

    def leaves(x):
        if isinstance(x, dict):
            for v in x.values():
                yield from leaves(v)
        elif isinstance(x, list):
            for v in x:
                yield from leaves(v)
        else:
            yield x
    assert all(v is None for v in leaves(t["record"])) and "BLANK" in t["_TEMPLATE"]
    assert {"harvest", "field", "crop", "provenance", "weather", "water", "development", "irrigation"} <= set(t["record"])
    assert "moisture_pct" in t["record"]["harvest"] and "protected" in t["record"]["field"]["coordinates"]


# ---------------------------------------------------------------------------------------------------------------- split isolation
def units_grid(n_fields=8, seasons=("2025-WS", "2026-WS", "2026-DS"), farms=3):
    return [split.Unit(observation_id=f"OBS-{f:03d}{s[-2:]}{s[:4]}", field_id=f"FLD-{f:03d}", farm_id=f"FRM-{f % farms:03d}", season_id=s)
            for f in range(n_fields) for s in seasons]


@pytest.mark.parametrize("design", ["field", "farm", "season", "field_and_season"])
def test_split_isolates_the_promised_axes_and_is_deterministic(design):
    us = units_grid()
    s = split.make_split(us, design=design)
    assert s == split.make_split(list(reversed(us)), design=design)  # order-independent, deterministic
    assert s.calibration and s.validation
    split.check_isolation(s, us)
    by = {u.observation_id: u for u in us}
    for axis in s.independent_axes:
        attr = {"field": "field_id", "farm": "farm_id", "season": "season_id"}[axis]
        assert {getattr(by[i], attr) for i in s.calibration}.isdisjoint({getattr(by[i], attr) for i in s.validation}), axis
    if design == "season":
        assert "SAME FIELDS" in s.note  # the weaker design says so
    if design == "field_and_season":
        assert s.excluded and set(s.independent_axes) == {"field", "season"}
    else:
        assert s.excluded == ()


def test_split_refuses_leakage_and_row_level_splitting():
    us = units_grid()
    with pytest.raises(split.SplitError, match="same field and season"):
        split.make_split(us + [split.Unit("OBS-DAILYROW", us[0].field_id, us[0].farm_id, us[0].season_id)])
    with pytest.raises(split.SplitError, match="at least two"):
        split.make_split([u for u in us if u.field_id == "FLD-000"], design="field")
    with pytest.raises(split.SplitError, match="more than one farm"):
        split.make_split(us + [split.Unit("OBS-X", "FLD-000", "FRM-999", "2030-WS")])
    s = split.make_split(us, design="field")
    leaked = split.Split("field", s.salt, 0.3, calibration=s.calibration + s.validation[:1], validation=s.validation[1:], excluded=(), independent_axes=("field",), note="")
    with pytest.raises(split.SplitError, match="leakage"):
        split.check_isolation(leaked, us)
    lost = split.Split("field", s.salt, 0.3, calibration=s.calibration[1:], validation=s.validation, excluded=(), independent_axes=("field",), note="")
    with pytest.raises(split.SplitError, match="lost"):
        split.check_isolation(lost, us)
    season = split.make_split(us, design="season")
    with pytest.raises(split.SplitError, match="field leakage"):  # a season split is NOT field-independent, and the checker proves it
        split.check_isolation(split.Split(**{**season.__dict__, "independent_axes": ("field",)}), us)


# ---------------------------------------------------------------------------------------------------------------- metrics
def test_metrics_values_and_undefined_cases():
    sim, obs_ = [4.0, 5.0, 6.0, 7.0], [3.0, 5.0, 7.0, 7.0]
    got = {m.name: m for m in metrics.evaluate(sim, obs_)}
    assert got["MAE"].value == pytest.approx(0.5) and got["Bias"].value == pytest.approx(0.0) and got["RMSE"].value == pytest.approx(math.sqrt(0.5))
    assert got["RE"].value == pytest.approx(((1 / 3) + 0 + (-1 / 7) + 0) / 4)
    ss = sum((o - 5.5) ** 2 for o in obs_)
    assert got["NSE"].value == pytest.approx(1 - 2.0 / ss)
    assert 0 < got["R2"].value <= 1
    assert metrics.r_squared([1, 2], [1, 2]).value is None and "fewer than 3" in metrics.r_squared([1, 2], [1, 2]).reason
    assert metrics.nse([1, 2, 3], [2, 2, 2]).value is None and "do not vary" in metrics.nse([1, 2, 3], [2, 2, 2]).reason
    assert metrics.relative_error([1], [0]).value is None and "zero" in metrics.relative_error([1], [0]).reason
    assert metrics.mae([], []).value is None and metrics.mae([None, 2.0], [1.0, 3.0]).n == 1  # unmatched pairs dropped and counted
    biased = metrics.evaluate([x + 2 for x in obs_], obs_)
    assert {m.name: m.value for m in biased}["R2"] == pytest.approx(1.0) and {m.name: m.value for m in biased}["Bias"] == pytest.approx(2.0)  # R2 ignores bias
    with pytest.raises(ValueError, match="length"):
        metrics.mae([1, 2], [1])
    with pytest.raises(ValueError):
        metrics.mae([math.nan], [1.0])
