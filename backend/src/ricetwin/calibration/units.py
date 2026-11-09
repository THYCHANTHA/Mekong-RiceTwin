"""Unit normalisation and moisture-basis conversion for yield statistics. Unknown units are REJECTED, never guessed.

Moisture conversion conserves dry matter: Y_target = Y_source x (1 - m_source) / (1 - m_target), moistures as fractions of the FRESH weight
(wet basis). It is only valid when BOTH moisture contents are known; an unknown moisture basis makes the conversion impossible (an error, not a default).
"""
from __future__ import annotations

import math

# canonical yield unit: t/ha. key = normalised unit text.
_YIELD_TO_T_HA = {
    "t/ha": 1.0, "t ha-1": 1.0, "tonne/ha": 1.0, "tonnes/ha": 1.0, "mt/ha": 1.0, "metric tonne/ha": 1.0, "metric tonnes per hectare": 1.0,
    "tonne/ha.": 1.0, "ton/ha": 1.0, "tons/ha": 1.0,
    "kg/ha": 1e-3, "kg ha-1": 1e-3, "kg per ha": 1e-3, "kg per ha harvested": 1e-3, "kg/ha harvested": 1e-3,
    "g/m2": 1e-2, "g m-2": 1e-2,
}
_AREA_TO_HA = {"ha": 1.0, "hectares": 1.0, "ares": 0.01, "are": 0.01, "m2": 1e-4, "square meters": 1e-4, "tha": 1000.0, "thousand hectares": 1000.0}
_MASS_TO_T = {"t": 1.0, "tonnes": 1.0, "tonne": 1.0, "tons": 1.0, "mt": 1.0, "kg": 1e-3, "kilograms": 1e-3, "tmt": 1000.0, "thousand metric tons": 1000.0}


class UnitError(ValueError):
    """Unknown or invalid unit / value."""


def _key(unit: str) -> str:
    return " ".join(unit.strip().lower().replace("·", " ").split())


def _factor(table: dict[str, float], unit: str, what: str) -> float:
    k = _key(unit)
    if k not in table:
        raise UnitError(f"unknown {what} unit {unit!r} (known: {', '.join(sorted(table))})")
    return table[k]


def _finite(v: float, what: str) -> float:
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
        raise UnitError(f"{what} must be a finite number, got {v!r}")
    if v < 0:
        raise UnitError(f"{what} must not be negative, got {v!r}")
    return float(v)


def yield_to_t_ha(value: float, unit: str) -> float:
    return _finite(value, "yield") * _factor(_YIELD_TO_T_HA, unit, "yield")


def area_to_ha(value: float, unit: str) -> float:
    return _finite(value, "area") * _factor(_AREA_TO_HA, unit, "area")


def mass_to_t(value: float, unit: str) -> float:
    return _finite(value, "mass") * _factor(_MASS_TO_T, unit, "mass")


def moisture_fraction(pct: float) -> float:
    m = _finite(pct, "moisture percentage")
    if m >= 100.0:
        raise UnitError(f"moisture percentage must be below 100, got {pct!r}")
    return m / 100.0


def convert_moisture(yield_value: float, from_moisture_pct: float | None, to_moisture_pct: float | None) -> float:
    """Re-express a grain weight at another moisture content (wet basis). Both moistures must be known."""
    if from_moisture_pct is None or to_moisture_pct is None:
        raise UnitError("moisture conversion needs BOTH moisture contents; an unknown moisture basis cannot be converted")
    y = _finite(yield_value, "yield")
    return y * (1.0 - moisture_fraction(from_moisture_pct)) / (1.0 - moisture_fraction(to_moisture_pct))


def moisture_range(yield_value: float, from_moisture_pct: float, to_low_pct: float, to_high_pct: float) -> tuple[float, float]:
    """The weight a dry-matter (or known-moisture) yield would have across a RANGE of plausible target moistures (for screening, not calibration)."""
    return convert_moisture(yield_value, from_moisture_pct, to_low_pct), convert_moisture(yield_value, from_moisture_pct, to_high_pct)
