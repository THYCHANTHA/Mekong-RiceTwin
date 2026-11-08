"""Downloadable exports. ONE implementation (server side); every file carries the provenance, simulation dates, engine version, weather hashes, scenario definitions,
assumptions, units and scientific limitations. No source code of any dependency is exported: only numbers and configuration produced by this project's own run."""
from __future__ import annotations

import csv
import io
import json
from typing import Callable

from ricetwin.scenarios.models import ComparisonReport

EXPORT_TITLE = "Mekong RiceTwin scenario comparison (illustrative research output)"


def export_header(report: ComparisonReport) -> dict:
    """Everything a downloaded file must say about itself."""
    m = report.manifest
    return {
        "title": EXPORT_TITLE,
        "comparison_id": report.comparison_id,
        "report_sha256": report.report_sha256,
        "model_status": "PROVISIONAL",
        "calibration_status": "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED",
        "statements": list(report.statements),
        "engine": {"name": m.engine_name, "version": m.engine_version},
        "weather": {"dataset_id": m.dataset_id, "source_raw_sha256": m.weather_source_raw_sha256},
        "scenarios": [
            {
                "scenario_id": e.scenario_id, "name": e.name, "kind": e.kind, "description": e.description,
                "rainfall_transformation": e.rainfall_transformation.description,
                "transformation_first_date": e.transformation_first_date.isoformat() if e.transformation_first_date else None,
                "transformation_last_date": e.transformation_last_date.isoformat() if e.transformation_last_date else None,
                "planting_date": e.planting_date.isoformat(), "simulation_start": e.simulation_start.isoformat(), "simulation_end": e.simulation_end.isoformat(),
                "original_weather_sha256": e.original_weather_sha256, "transformed_weather_sha256": e.transformed_weather_sha256,
                "input_sha256": e.input_sha256, "result_sha256": e.result_sha256, "crop": e.crop.engine_crop,
            }
            for e in m.entries
        ],
        "last_simulated_dates": {o.manifest.scenario_id: o.result.summary.last_simulated_date.isoformat() for o in report.outcomes},
        "economics_inputs": report.economics_inputs.model_dump(mode="json"),
        "economics_inputs_are_defaults": report.economics_inputs_are_defaults,
        "limitations": list(report.limitations),
    }


def _comment_block(report: ComparisonReport, extra: list[str]) -> list[str]:
    h = export_header(report)
    lines = [f"# {h['title']}", f"# comparison_id: {h['comparison_id']}  report_sha256: {h['report_sha256']}",
             f"# model status: {h['model_status']}; calibration: {h['calibration_status']}",
             f"# engine: {h['engine']['name']} {h['engine']['version']}",
             f"# weather dataset: {h['weather']['dataset_id']}  (raw source SHA-256 {h['weather']['source_raw_sha256']})"]
    lines += [f"# STATEMENT: {s}" for s in h["statements"]]
    for s in h["scenarios"]:
        window = f"transformation {s['transformation_first_date']}..{s['transformation_last_date']}" if s["transformation_first_date"] else "no transformation"
        lines.append(
            f"# scenario {s['scenario_id']} ({s['name']}, {s['kind']}): {s['rainfall_transformation']}; {window}; planting {s['planting_date']}; "
            f"weather window {s['simulation_start']}..{s['simulation_end']}; original weather sha256 {s['original_weather_sha256']}; "
            f"transformed weather sha256 {s['transformed_weather_sha256']}; input sha256 {s['input_sha256']}; result sha256 {s['result_sha256']}"
        )
    lines.append("# last simulated day per scenario: " + ", ".join(f"{k} {v}" for k, v in h["last_simulated_dates"].items()))
    e = h["economics_inputs"]
    lines.append(
        f"# economics assumptions ({'illustrative DEFAULT placeholders' if h['economics_inputs_are_defaults'] else 'user-configured'}; {e['currency']}): "
        f"price {e['price_per_kg_usd']}/kg, seed {e['seed_cost_per_ha_usd']}/ha, fertilizer {e['fertilizer_cost_per_ha_usd']}/ha, labor {e['labor_cost_per_ha_usd']}/ha, "
        f"irrigation {e['irrigation_cost_per_ha_usd']}/ha, other {e['other_cost_per_ha_usd']}/ha, area {e['area_ha']} ha, yield basis {e['yield_basis']}"
    )
    lines += [f"# LIMITATION: {x}" for x in h["limitations"]]
    lines += [f"# {x}" for x in extra]
    return lines


def _csv_text(preamble: list[str], rows: list[list]) -> str:
    buf = io.StringIO()
    for line in preamble:
        buf.write(line + "\n")
    w = csv.writer(buf, lineterminator="\n")
    w.writerows(rows)
    return buf.getvalue()


def _cell(v) -> str:
    return "" if v is None else (repr(v) if isinstance(v, float) else str(v))


def summary_csv(report: ComparisonReport) -> str:
    rows: list[list] = [["scenario_id", "scenario_name", "group", "metric_id", "metric_label", "unit", "value", "available", "unavailable_reason",
                         "delta_absolute_vs_normal", "delta_percent_vs_normal", "delta_unavailable_reason"]]
    for o in report.outcomes:
        deltas = {d.id: d for d in o.deltas_vs_normal}
        for m in o.metrics:
            d = deltas[m.id]
            rows.append([o.manifest.scenario_id, o.definition.name, m.group, m.id, m.label, m.unit, _cell(m.value), str(m.available).lower(), m.unavailable_reason or "",
                         _cell(d.absolute), _cell(d.percent), d.percent_unavailable_reason or d.absolute_unavailable_reason or ""])
        ec = o.economics
        for mid, label, unit, value in (
            ("harvest_quantity_kg", "Harvest quantity", "kg", ec.harvest_quantity_kg), ("gross_revenue_usd", "Gross revenue", "USD", ec.gross_revenue_usd),
            ("total_cost_usd", "Total estimated cost", "USD", ec.total_cost_usd), ("profit_usd", "Estimated profit", "USD", ec.profit_usd),
            ("profit_per_ha_usd", "Estimated profit per hectare", "USD/ha", ec.profit_per_ha_usd),
            ("break_even_price_per_kg_usd", "Break-even price", "USD/kg", ec.break_even_price_per_kg_usd),
        ):
            rows.append([o.manifest.scenario_id, o.definition.name, "economics (ILLUSTRATIVE ESTIMATE)", mid, label, unit, _cell(value), str(value is not None).lower(),
                         "" if value is not None else "nothing was harvested: undefined", "", "", ""])
    return _csv_text(_comment_block(report, ["units: see the unit column of each row; one row per scenario and metric"]), rows)


def daily_csv(report: ComparisonReport) -> str:
    s = report.series
    head = ["date", "day_after_planting"] + [f"{c.id}__{v.scenario_id}" for c in s.channels for v in c.by_scenario]
    rows: list[list] = [head]
    for i, d in enumerate(s.dates):
        rows.append([d.isoformat(), _cell(s.day_after_planting[i])] + [_cell(v.values[i]) for c in s.channels for v in c.by_scenario])
    units = "; ".join(f"{c.id} [{c.unit}{', cumulative' if c.transformation == 'cumulative_sum' else ''}]" for c in s.channels)
    extra = [f"units: {units}", f"alignment: {s.alignment_note}", "empty cell = the scenario has no record for that date (its season had ended)"]
    return _csv_text(_comment_block(report, extra), rows)


def manifest_json(report: ComparisonReport) -> str:
    body = {"export_header": export_header(report), "request": json.loads(report.request.model_dump_json()), "manifest": json.loads(report.manifest.model_dump_json())}
    return json.dumps(body, indent=2, ensure_ascii=True) + "\n"


def report_json(report: ComparisonReport) -> str:
    body = {"export_header": export_header(report), "report": json.loads(report.model_dump_json())}
    return json.dumps(body, indent=1, ensure_ascii=True) + "\n"


EXPORTS: dict[str, tuple[Callable[[ComparisonReport], str], str, str]] = {
    "summary_csv": (summary_csv, "text/csv; charset=utf-8", "csv"),
    "daily_csv": (daily_csv, "text/csv; charset=utf-8", "csv"),
    "manifest_json": (manifest_json, "application/json", "json"),
    "report_json": (report_json, "application/json", "json"),
}
