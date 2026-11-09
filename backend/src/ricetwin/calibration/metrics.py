"""Validation metrics (simulated vs observed). Each returns a value AND, when undefined, None with the reason: nothing is returned as 0 or inf by default.

  MAE   = mean |S - O|                      units of the variable; robust, does not show direction
  RMSE  = sqrt(mean (S - O)^2)              units of the variable; weights large errors; >= MAE
  Bias  = mean (S - O)                      units; sign shows over/under-estimation; errors can cancel
  RE    = (S - O) / O per pair, mean        fraction; undefined when any O = 0; unstable for small O
  R2    = squared Pearson correlation       unitless; measures association only, NOT agreement (a biased model can have R2 = 1)
  NSE   = 1 - sum (S-O)^2 / sum (O - mean O)^2   unitless, <= 1; undefined when the observations do not vary; sensitive to outliers;
                                            meaningful for time series of ONE variable (canopy, soil water, ponding), not for a handful of yields
Acceptance thresholds are NOT defined here (docs/calibration/VALIDATION_SPLIT.md): they need measurement uncertainty, which does not exist yet.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Sequence


@dataclass(frozen=True)
class Metric:
    name: str
    value: float | None
    n: int
    reason: str | None = None


def _pairs(sim: Sequence[float], obs: Sequence[float]) -> list[tuple[float, float]]:
    if len(sim) != len(obs):
        raise ValueError(f"simulated ({len(sim)}) and observed ({len(obs)}) differ in length; pair them by field-season/date first")
    out = []
    for s, o in zip(sim, obs):
        if s is None or o is None:
            continue  # unmatched pairs are dropped, and the count n says so
        if not (math.isfinite(s) and math.isfinite(o)):
            raise ValueError("non-finite value in a metric input")
        out.append((float(s), float(o)))
    return out


def _undefined(name: str, n: int, reason: str) -> Metric:
    return Metric(name, None, n, reason)


def mae(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    return _undefined("MAE", 0, "no paired values") if not p else Metric("MAE", math.fsum(abs(s - o) for s, o in p) / len(p), len(p))


def rmse(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    return _undefined("RMSE", 0, "no paired values") if not p else Metric("RMSE", math.sqrt(math.fsum((s - o) ** 2 for s, o in p) / len(p)), len(p))


def bias(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    return _undefined("Bias", 0, "no paired values") if not p else Metric("Bias", math.fsum(s - o for s, o in p) / len(p), len(p))


def relative_error(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    if not p:
        return _undefined("RE", 0, "no paired values")
    if any(o == 0 for _, o in p):
        return _undefined("RE", len(p), "an observed value is zero: relative error is undefined")
    return Metric("RE", math.fsum((s - o) / o for s, o in p) / len(p), len(p))


def r_squared(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    n = len(p)
    if n < 3:
        return _undefined("R2", n, "fewer than 3 pairs: a correlation is not meaningful")
    ms, mo = math.fsum(s for s, _ in p) / n, math.fsum(o for _, o in p) / n
    sxy = math.fsum((s - ms) * (o - mo) for s, o in p)
    sxx, syy = math.fsum((s - ms) ** 2 for s, _ in p), math.fsum((o - mo) ** 2 for _, o in p)
    if sxx == 0 or syy == 0:
        return _undefined("R2", n, "simulated or observed values do not vary: correlation undefined")
    return Metric("R2", sxy * sxy / (sxx * syy), n)


def nse(sim, obs) -> Metric:
    p = _pairs(sim, obs)
    n = len(p)
    if n < 3:
        return _undefined("NSE", n, "fewer than 3 pairs")
    mo = math.fsum(o for _, o in p) / n
    den = math.fsum((o - mo) ** 2 for _, o in p)
    if den == 0:
        return _undefined("NSE", n, "observations do not vary: NSE undefined")
    return Metric("NSE", 1.0 - math.fsum((s - o) ** 2 for s, o in p) / den, n)


ALL = (mae, rmse, bias, relative_error, r_squared, nse)


def evaluate(sim, obs) -> tuple[Metric, ...]:
    return tuple(f(sim, obs) for f in ALL)
