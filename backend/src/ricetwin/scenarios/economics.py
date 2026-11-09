"""Illustrative economics for one hectare-based season. A SEPARATE calculator: it takes a harvested yield and explicit, editable assumptions.

    Revenue = harvest quantity x selling price        Profit = Revenue - total costs

EVERY output is an ILLUSTRATIVE ESTIMATE from user-configured or synthetic placeholder prices. It is not real Cambodian farm profit and not measured
farmer income. The default numbers are round placeholders of a plausible order of magnitude; they are NOT taken from any market survey or statistic.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

STATUS: Literal["ILLUSTRATIVE_ESTIMATE"] = "ILLUSTRATIVE_ESTIMATE"
STATEMENT = (
    "ILLUSTRATIVE ESTIMATE from user-configured or synthetic placeholder prices. Not real Cambodian farm profit and not measured farmer income."
)
DEFAULTS_STATUS = "ILLUSTRATIVE_PLACEHOLDER_NOT_MARKET_DATA"
KG_PER_TONNE = 1000.0


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class EconomicsInputs(_Frozen):
    """Every assumption is an input. Currency: USD. Costs are per hectare and applied equally to every scenario (management is not changed between them)."""

    currency: Literal["USD"] = "USD"
    price_per_kg_usd: float = Field(default=0.30, ge=0.0, le=100.0, allow_inf_nan=False)
    seed_cost_per_ha_usd: float = Field(default=60.0, ge=0.0, le=1e6, allow_inf_nan=False)
    fertilizer_cost_per_ha_usd: float = Field(default=150.0, ge=0.0, le=1e6, allow_inf_nan=False)
    labor_cost_per_ha_usd: float = Field(default=300.0, ge=0.0, le=1e6, allow_inf_nan=False)
    irrigation_cost_per_ha_usd: float = Field(default=0.0, ge=0.0, le=1e6, allow_inf_nan=False)  # the modelled baseline is rainfed: no irrigation is applied
    other_cost_per_ha_usd: float = Field(default=80.0, ge=0.0, le=1e6, allow_inf_nan=False)
    area_ha: float = Field(default=1.0, gt=0.0, le=1e4, allow_inf_nan=False)
    yield_basis: Literal["dry", "fresh"] = "dry"  # which simulated grain yield is sold: dry grain yield (default) or the engine's fresh-weight yield


class IrrigationWaterCost(_Frozen):
    """Day 9: a VARIABLE irrigation cost proportional to the gross irrigation applied (pumping, fuel, water fee). Same illustrative status as every other default:
    0.40 USD per mm per hectare (= 0.04 USD per m3, since 1 mm on 1 ha = 10 m3) is a round placeholder, not a surveyed Cambodian price."""

    cost_per_mm_per_ha_usd: float = Field(default=0.40, ge=0.0, le=1000.0, allow_inf_nan=False)


class CostLine(_Frozen):
    item: str
    usd_per_ha: float
    usd_total: float


class EconomicsResult(_Frozen):
    status: Literal["ILLUSTRATIVE_ESTIMATE"]
    statement: str
    currency: Literal["USD"]
    yield_basis: Literal["dry", "fresh"]
    yield_t_ha: float
    area_ha: float
    harvest_quantity_kg: float
    price_per_kg_usd: float
    gross_revenue_usd: float
    revenue_per_ha_usd: float
    cost_lines: tuple[CostLine, ...]
    total_cost_usd: float
    cost_per_ha_usd: float
    profit_usd: float
    profit_per_ha_usd: float
    break_even_price_per_kg_usd: float | None  # None when nothing is harvested (undefined, not infinite)
    formulas: tuple[str, ...]


FORMULAS = (
    "harvest quantity (kg) = yield (t/ha) x 1000 x area (ha)",
    "gross revenue = harvest quantity (kg) x selling price (USD/kg)",
    "total cost = sum over cost items of (cost per ha x area)",
    "profit = gross revenue - total cost; profit per ha = profit / area",
    "break-even price (USD/kg) = total cost / harvest quantity, undefined when the quantity is zero",
)


WATER_COST_FORMULA = "irrigation cost per ha = fixed irrigation cost per ha + variable cost (USD per mm per ha) x gross irrigation applied (mm)"


def evaluate(inputs: EconomicsInputs, dry_yield_t_ha: float, fresh_yield_t_ha: float, *, irrigation_mm: float = 0.0,
             water_cost: IrrigationWaterCost | None = None) -> EconomicsResult:
    """ONE calculator for every comparison. Day 8 calls it without `water_cost` (identical output to Day 8). Day 9 passes the gross irrigation of a
    strategy and a per-mm water cost, which is added to the Irrigation cost line; every other assumption is shared unchanged by all strategies."""
    y = dry_yield_t_ha if inputs.yield_basis == "dry" else fresh_yield_t_ha
    if not (y >= 0.0) or y != y:  # negative or NaN yields cannot be priced
        raise ValueError(f"yield must be a non-negative number, got {y!r}")
    if not (irrigation_mm >= 0.0) or irrigation_mm != irrigation_mm:
        raise ValueError(f"irrigation must be a non-negative number of mm, got {irrigation_mm!r}")
    irrigation_per_ha = inputs.irrigation_cost_per_ha_usd + (water_cost.cost_per_mm_per_ha_usd * irrigation_mm if water_cost is not None else 0.0)
    quantity_kg = y * KG_PER_TONNE * inputs.area_ha
    revenue = quantity_kg * inputs.price_per_kg_usd
    items = (
        ("Seed", inputs.seed_cost_per_ha_usd), ("Fertilizer", inputs.fertilizer_cost_per_ha_usd), ("Labor", inputs.labor_cost_per_ha_usd),
        ("Irrigation", irrigation_per_ha), ("Other operating expenses", inputs.other_cost_per_ha_usd),
    )
    lines = tuple(CostLine(item=n, usd_per_ha=c, usd_total=c * inputs.area_ha) for n, c in items)
    total_cost = sum(line.usd_total for line in lines)
    profit = revenue - total_cost
    return EconomicsResult(
        status=STATUS, statement=STATEMENT, currency=inputs.currency, yield_basis=inputs.yield_basis, yield_t_ha=y, area_ha=inputs.area_ha,
        harvest_quantity_kg=quantity_kg, price_per_kg_usd=inputs.price_per_kg_usd, gross_revenue_usd=revenue, revenue_per_ha_usd=revenue / inputs.area_ha,
        cost_lines=lines, total_cost_usd=total_cost, cost_per_ha_usd=total_cost / inputs.area_ha, profit_usd=profit, profit_per_ha_usd=profit / inputs.area_ha,
        break_even_price_per_kg_usd=(total_cost / quantity_kg) if quantity_kg > 0.0 else None,
        formulas=FORMULAS if water_cost is None else FORMULAS + (WATER_COST_FORMULA,),
    )
