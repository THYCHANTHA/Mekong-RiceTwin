"""Ingestion of the published CAS rice table (Table 4.a "Temporary Crops ... areas planted/harvested, production/yield") into reference statistics.

Transformation (documented in data/processed/cambodia_agriculture/TRANSFORMATION.md):
  1. locate Table 4.a by its title and the unit row containing 'kg per ha harvested' (not by fixed row numbers);
  2. find the column group of each paddy type by its header label (Non-aromatic / Aromatic / Sticky paddy) and, inside it, the columns labelled
     Area planted, Area harvested, Quantity harvested, Yield;
  3. keep the 'Total' row of every geography (Cambodia, zones, provinces); names validated against the 25 provinces and 4 zones;
  4. convert units explicitly (ha, tonnes, kg per ha harvested -> t/ha); NOTHING is interpolated or filled: an empty cell stays missing and is reported;
  5. quality checks: duplicates, missing values, area harvested <= area planted, published yield vs quantity/area (rounding tolerance), geography.
The classification attached to every record: paddy as reported by the holder, moisture basis UNKNOWN, all seasons of the 12-month reference period.
"""
from __future__ import annotations

import math
import re
from datetime import date
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from ricetwin.calibration import geography, units
from ricetwin.calibration.classify import RiceType, classify_rice_type
from ricetwin.calibration.sources import DataSource, sha256_file
from ricetwin.calibration.xlsx import Workbook

YIELD_ROUNDING_TOLERANCE_KG_HA = 10.0  # published yields are rounded to 10 kg/ha
SHEET = "CropProdInput"
FIELDS = {"area_planted_ha": "Area planted", "area_harvested_ha": "Area harvested", "quantity_t": "Quantity harvested", "yield_kg_ha": "Yield"}


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ReferenceStatistic(_Frozen):
    """One published rice figure set for one geography and rice type. Values are as published (after explicit unit conversion); None = not published."""

    source_id: str
    source_file: str
    source_file_sha256: str
    table: str
    cell_reference: str  # sheet!row and columns, so every number can be traced
    geography: str
    geography_level: Literal["country", "zone", "province"]
    rice_type: RiceType
    season: Literal["agricultural_year_all_seasons"] = "agricultural_year_all_seasons"
    yield_basis: Literal["paddy_as_reported"] = "paddy_as_reported"
    moisture_basis: Literal["unknown"] = "unknown"
    reference_period_start: date | None
    reference_period_end: date | None
    area_planted_ha: float | None
    area_harvested_ha: float | None
    quantity_paddy_t: float | None
    yield_published_t_ha: float | None
    yield_from_quantity_t_ha: float | None  # quantity / area harvested (consistency check only; the published yield is the reference)
    data_status: Literal["OFFICIAL_PUBLISHED_STATISTIC"] = "OFFICIAL_PUBLISHED_STATISTIC"


class QualityIssue(_Frozen):
    severity: Literal["error", "warning", "info"]
    code: str
    where: str
    message: str


class IngestResult(_Frozen):
    source_id: str
    source_file: str
    source_file_sha256: str
    table_title: str
    table_title_reference_period_text: str
    records: tuple[ReferenceStatistic, ...]
    issues: tuple[QualityIssue, ...]


class IngestError(ValueError):
    """The table cannot be located or read safely."""


_MONTHS = {m: i for i, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"), 1)}
_PERIOD = re.compile(r"(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})\s*[-–]\s*(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})")


def parse_period(text: str) -> tuple[date, date] | None:
    """'1 July 2022 - 30 June 2023' -> (2022-07-01, 2023-06-30); None when no such period is written."""
    m = _PERIOD.search(text or "")
    if not m:
        return None
    d1, m1, y1, d2, m2, y2 = m.groups()
    try:
        return date(int(y1), _MONTHS[m1.lower()], int(d1)), date(int(y2), _MONTHS[m2.lower()], int(d2))
    except (KeyError, ValueError):
        return None


def _num(v: str | None) -> float | None:
    if v is None or str(v).strip() in ("", "-", "..", "n/a"):
        return None
    x = float(v)
    if not math.isfinite(x):
        raise IngestError(f"non-finite number {v!r}")
    return x


def ingest_cas_table_4a(path: str | Path, source: DataSource) -> IngestResult:
    path = Path(path)
    wb = Workbook(path)
    rows = list(wb.rows(SHEET))
    # 1. the table: the title row, then the first unit row containing 'kg per ha harvested' after it
    t_idx = next((i for i, r in enumerate(rows) if str(r.get("A") or "").startswith("Table 4.a")), None)
    if t_idx is None:
        raise IngestError("Table 4.a not found")
    title = rows[t_idx].get("A")
    u_idx = next((i for i in range(t_idx, min(t_idx + 10, len(rows))) if any("kg per ha harvested" in v for v in rows[i].cells.values())), None)
    if u_idx is None:
        raise IngestError("unit row with 'kg per ha harvested' not found under Table 4.a")
    group_row = next(r for r in rows[t_idx:u_idx] if any("paddy" in v.lower() for v in r.cells.values()))
    field_row = rows[u_idx - 1]
    # 2. column groups (ordered by column), then the four fields inside each paddy group
    def col_key(c: str) -> tuple[int, str]:
        return (len(c), c)
    starts = sorted(group_row.cells.items(), key=lambda kv: col_key(kv[0]))
    groups: dict[RiceType, dict[str, str]] = {}
    issues: list[QualityIssue] = []
    for k, (col, label) in enumerate(starts):
        if "paddy" not in label.lower():
            continue
        rice = classify_rice_type(label)
        end = starts[k + 1][0] if k + 1 < len(starts) else "ZZZZ"
        inside = {c: v for c, v in field_row.cells.items() if col_key(col) <= col_key(c) < col_key(end)}
        cols = {}
        for key, header in FIELDS.items():
            match = [c for c, v in inside.items() if v.strip().startswith(header)]
            if len(match) != 1:
                raise IngestError(f"{label}: expected exactly one '{header}' column, found {len(match)}")
            cols[key] = match[0]
        units_row = rows[u_idx]
        expect = {"area_planted_ha": "ha", "area_harvested_ha": "ha", "quantity_t": "tonnes", "yield_kg_ha": "kg per ha harvested"}
        for key, unit in expect.items():
            got = (units_row.get(cols[key]) or "").strip().lower()
            if got != unit:
                raise IngestError(f"{label}/{FIELDS[key]}: unit {got!r}, expected {unit!r}")
        groups[rice] = cols
    if "non_aromatic_paddy" not in groups or "aromatic_paddy" not in groups:
        raise IngestError("non-aromatic and aromatic paddy columns are both required")
    # 3. Total rows per geography, until the next 'Source:' line
    records: list[ReferenceStatistic] = []
    seen: set[tuple[str, str]] = set()
    current = None
    sha = sha256_file(path)
    for r in rows[u_idx + 1:]:
        a = r.get("A")
        if a and str(a).startswith("Source"):
            break
        if a:
            current = geography.canonical(a)
        if (r.get("B") or "").strip() != "Total":
            continue
        try:
            level = geography.level_of(current)
        except geography.GeographyError as exc:
            issues.append(QualityIssue(severity="error", code="UNKNOWN_GEOGRAPHY", where=f"{SHEET}!{r.number}", message=str(exc)))
            continue
        for rice, cols in groups.items():
            where = f"{SHEET}!{r.number} cols {cols['area_planted_ha']},{cols['area_harvested_ha']},{cols['quantity_t']},{cols['yield_kg_ha']}"
            key = (current, rice)
            if key in seen:
                issues.append(QualityIssue(severity="error", code="DUPLICATE", where=where, message=f"second Total row for {current} / {rice}; not ingested"))
                continue
            seen.add(key)
            ap, ah, q, y = (_num(r.get(cols[k])) for k in ("area_planted_ha", "area_harvested_ha", "quantity_t", "yield_kg_ha"))
            for name, v in (("area planted", ap), ("area harvested", ah), ("quantity harvested", q), ("yield", y)):
                if v is None:
                    issues.append(QualityIssue(severity="info" if rice == "sticky_paddy" else "warning", code="MISSING_VALUE", where=where,
                                               message=f"{current} / {rice}: {name} not published (left missing, not interpolated)"))
            y_t = units.yield_to_t_ha(y, "kg per ha harvested") if y is not None else None
            y_q = (units.mass_to_t(q, "tonnes") / units.area_to_ha(ah, "ha")) if (q is not None and ah) else None
            if ap is not None and ah is not None and ah > ap + 1e-6:
                issues.append(QualityIssue(severity="warning", code="HARVESTED_EXCEEDS_PLANTED", where=where, message=f"{current} / {rice}: {ah} ha harvested > {ap} ha planted"))
            if y is not None and y_q is not None and abs(y_q * 1000.0 - y) > YIELD_ROUNDING_TOLERANCE_KG_HA / 2 + 1e-9:
                issues.append(QualityIssue(severity="warning", code="YIELD_INCONSISTENT", where=where,
                                           message=f"{current} / {rice}: published {y:g} kg/ha vs quantity/area {y_q * 1000:.1f} kg/ha (more than rounding)"))
            records.append(ReferenceStatistic(
                source_id=source.source_id, source_file=path.name, source_file_sha256=sha, table="Table 4.a", cell_reference=where, geography=current,
                geography_level=level, rice_type=rice, reference_period_start=source.reference_period_start, reference_period_end=source.reference_period_end,
                area_planted_ha=ap, area_harvested_ha=ah, quantity_paddy_t=q, yield_published_t_ha=y_t, yield_from_quantity_t_ha=y_q,
            ))
    found = {g for g, _ in seen}
    for p in geography.PROVINCES:
        if p not in found:
            issues.append(QualityIssue(severity="warning", code="PROVINCE_ABSENT", where="Table 4.a", message=f"{p} has no Total row in this table"))
    if geography.COUNTRY not in found:
        raise IngestError("no national (Cambodia) Total row")
    period_text = title.split(",")[-1].strip() if "," in title else ""
    stated = parse_period(period_text)
    if stated is None:
        issues.append(QualityIssue(severity="warning", code="REFERENCE_PERIOD_LABEL_UNREADABLE", where="Table 4.a title", message=f"no 'D Month YYYY - D Month YYYY' period in {period_text!r}"))
    elif stated != (source.reference_period_start, source.reference_period_end):
        impossible = stated[1] <= stated[0]
        issues.append(QualityIssue(severity="warning", code="REFERENCE_PERIOD_LABEL_MISMATCH", where="Table 4.a title",
                                   message=f"table title states {stated[0]}..{stated[1]}{' (an impossible period)' if impossible else ''}; the survey reference period is "
                                           f"{source.reference_period_start}..{source.reference_period_end}. Unresolved: the survey period is attached to the records."))
    return IngestResult(source_id=source.source_id, source_file=path.name, source_file_sha256=sha, table_title=title, table_title_reference_period_text=period_text,
                        records=tuple(records), issues=tuple(issues))
