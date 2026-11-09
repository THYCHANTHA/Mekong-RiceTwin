"""Can a reference rice statistic be compared with the RiceTwin simulated yield? Rules, not judgement calls hidden in prose.

Each dimension is assessed separately (rice type, season, yield basis/moisture, geography, period, statistic type); the overall label is
  NOT_COMPARABLE        if any dimension is blocking,
  COMPARABLE            only if every dimension matches,
  PARTIALLY_COMPARABLE  otherwise.
No statistic in this register is usable for CALIBRATION: official statistics are Level 1/2 evidence (plausibility screening only); calibration needs Level 3
field observations (docs/calibration/CALIBRATION_PROTOCOL.md).
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict

from ricetwin.calibration import units

Label = Literal["COMPARABLE", "PARTIALLY_COMPARABLE", "NOT_COMPARABLE"]
DimensionStatus = Literal["match", "partial", "blocking"]
ScreeningMoisturePct = (12.0, 14.0)  # ASSUMED range for a paddy weight of unknown moisture (FAO cereal convention 12-14 %); used for SCREENING only


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class ModelOutput(_Frozen):
    """What the simulated number IS (from the engine source and the Day 4 configuration)."""

    description: str
    value_t_ha: float
    rice_type: Literal["model_generic_paddy"] = "model_generic_paddy"
    season: Literal["model_single_wet_season"] = "model_single_wet_season"
    yield_basis: Literal["dry_matter_0pct_moisture"] = "dry_matter_0pct_moisture"
    moisture_pct: float = 0.0
    geography: str
    geography_level: Literal["point"] = "point"
    weather_year: int
    calibration_status: Literal["NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"] = "NOT_CALIBRATED_NOT_LOCALLY_VALIDATED"


class Reference(_Frozen):
    reference_id: str
    source_id: str
    description: str
    value_t_ha: float | None
    rice_type: Literal["non_aromatic_paddy", "aromatic_paddy", "sticky_paddy", "all_rice"]
    season: Literal["wet_season", "dry_season", "agricultural_year_all_seasons"]
    yield_basis: Literal["paddy_as_reported", "paddy_rough_rice", "milled_rice"]
    moisture_pct: float | None  # None = not stated
    geography: str
    geography_level: Literal["country", "zone", "province"]
    period: str
    statistic_type: Literal["official_survey_self_reported", "official_census_self_reported", "secondary_estimate"]


class Dimension(_Frozen):
    name: str
    status: DimensionStatus
    reason: str


class Assessment(_Frozen):
    reference: Reference
    model: ModelOutput
    label: Label
    dimensions: tuple[Dimension, ...]
    model_at_reference_basis_t_ha: tuple[float, float] | None  # model dry matter expressed at the reference moisture (range when unknown); None if no basis exists
    ratio_model_to_reference: tuple[float, float] | None
    usable_for_calibration: Literal[False] = False
    use: str


def _dims(r: Reference, m: ModelOutput, study_province: str) -> list[Dimension]:
    d = []
    if r.rice_type == "non_aromatic_paddy":
        d.append(Dimension(name="rice type", status="partial", reason="Non-aromatic paddy is the closest category to the engine's generic PaddyRice (104-day, Los Banos defaults), but the varieties behind the statistic are unknown and mixed."))
    elif r.rice_type == "all_rice":
        d.append(Dimension(name="rice type", status="partial", reason="All rice types together (about 80 % non-aromatic by production); mixes aromatic, photoperiod-sensitive varieties the model does not represent."))
    else:
        d.append(Dimension(name="rice type", status="blocking", reason=f"{r.rice_type.replace('_', ' ')}: traditional/aromatic or glutinous varieties with different duration and harvest index than the generic PaddyRice crop file."))
    if r.season == "wet_season":
        d.append(Dimension(name="season", status="partial", reason="Wet season matches the simulated season, but the statistic covers all wet-season planting dates and varieties, the model one planting date (15 June)."))
    elif r.season == "agricultural_year_all_seasons":
        d.append(Dimension(name="season", status="partial", reason="Sum of all harvests of a 12-month period (wet AND dry season, which differ in yield); the model simulates one wet season."))
    else:
        d.append(Dimension(name="season", status="blocking", reason="Dry-season rice (irrigated, different weather) vs a simulated wet season."))
    if r.yield_basis == "milled_rice":
        d.append(Dimension(name="yield basis", status="blocking", reason="Milled rice (husk and bran removed) vs grain dry matter: a milling factor would have to be assumed."))
    elif r.moisture_pct is None:
        d.append(Dimension(name="yield basis", status="partial", reason="Paddy weight at an UNSTATED moisture vs model dry matter (0 %). Only a screening range is possible (assumed 12-14 % moisture); it is not a conversion."))
    else:
        d.append(Dimension(name="yield basis", status="match", reason=f"Paddy at a stated {r.moisture_pct:g} % moisture: the model dry matter can be converted exactly."))
    if r.geography_level == "province" and r.geography == study_province:
        d.append(Dimension(name="geography", status="partial", reason=f"Province of the study site ({study_province}); a province average over many fields, soils and water regimes vs one simulated point."))
    elif r.geography_level == "province":
        d.append(Dimension(name="geography", status="blocking", reason=f"{r.geography} is not the study province."))
    else:
        d.append(Dimension(name="geography", status="partial", reason=f"{r.geography_level.title()} average vs one simulated point in Prey Veng: national/zonal plausibility screening only."))
    d.append(Dimension(name="period", status="partial", reason=f"Statistic period {r.period} vs simulated weather of {m.weather_year}; inter-annual variation is not represented."))
    d.append(Dimension(name="statistic type", status="partial", reason={"official_survey_self_reported": "Survey estimate from farmers' recall (no crop cuts); sampling error not published in the tabulation.",
                                                                       "official_census_self_reported": "Census figures from farmers' recall; one decimal.",
                                                                       "secondary_estimate": "Secondary estimate (ministry figures and analyst estimates), internally inconsistent in places."}[r.statistic_type]))
    d.append(Dimension(name="model status", status="partial", reason="Simulated potential-level yield (no pests, nutrients, lodging; no waterlogging response); uncalibrated."))
    return d


def assess(r: Reference, m: ModelOutput, study_province: str = "Prey Veng") -> Assessment:
    dims = _dims(r, m, study_province)
    label: Label = "NOT_COMPARABLE" if any(x.status == "blocking" for x in dims) else ("COMPARABLE" if all(x.status == "match" for x in dims) else "PARTIALLY_COMPARABLE")
    at_basis = ratio = None
    if label != "NOT_COMPARABLE":  # no number is produced for a pair that must not be compared numerically
        if r.moisture_pct is not None:
            v = units.convert_moisture(m.value_t_ha, m.moisture_pct, r.moisture_pct)
            at_basis = (v, v)
        else:
            at_basis = units.moisture_range(m.value_t_ha, m.moisture_pct, *ScreeningMoisturePct)
        if r.value_t_ha:
            ratio = (at_basis[0] / r.value_t_ha, at_basis[1] / r.value_t_ha)
    use = ("Plausibility screening only (Level 1/2 evidence). Not usable for calibration or validation." if label != "NOT_COMPARABLE"
           else "Context only: do not compare numerically with the simulated yield.")
    return Assessment(reference=r, model=m, label=label, dimensions=tuple(dims), model_at_reference_basis_t_ha=at_basis, ratio_model_to_reference=ratio, use=use)
