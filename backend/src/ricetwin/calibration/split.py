"""Calibration / validation split for future field observations. The unit of splitting is a WHOLE field-season (never daily rows).

Designs (named explicitly, because they test different things):
  field             all seasons of a field go together                 -> independent FIELDS (spatial transfer); seasons may repeat
  farm              all fields of a farm go together                    -> independent FARMS (and therefore fields)
  season            whole seasons are held out                          -> independent SEASONS (temporal transfer); fields REPEAT, so this is weaker
  field_and_season  held-out fields AND held-out seasons (double block) -> independent fields AND seasons; units mixing a calibration field with a
                                                                           validation season (or the reverse) are EXCLUDED from both sides and listed

Assignment is deterministic (SHA-256 of the group key and a recorded salt), independent of input order, and is made BEFORE any model run.
"""
from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Literal, Sequence

Design = Literal["field", "farm", "season", "field_and_season"]
INDEPENDENCE: dict[str, tuple[str, ...]] = {"field": ("field",), "farm": ("farm", "field"), "season": ("season",), "field_and_season": ("field", "season")}


class SplitError(ValueError):
    """The split cannot be made without leakage, or is degenerate."""


@dataclass(frozen=True)
class Unit:
    """A field-season (one split unit)."""

    observation_id: str
    field_id: str
    farm_id: str
    season_id: str


@dataclass(frozen=True)
class Split:
    design: Design
    salt: str
    validation_fraction: float
    calibration: tuple[str, ...]  # observation ids
    validation: tuple[str, ...]
    excluded: tuple[str, ...]  # field_and_season only: units that would connect the two sides
    independent_axes: tuple[str, ...]
    note: str


_ATTR = {"field": "field_id", "farm": "farm_id", "season": "season_id"}


def _score(group: str, salt: str) -> float:
    return int(hashlib.sha256(f"{salt}|{group}".encode()).hexdigest()[:15], 16) / float(16**15)


def _choose(groups: list[str], fraction: float, salt: str, what: str) -> set[str]:
    if len(groups) < 2:
        raise SplitError(f"at least two distinct {what} groups are needed for independent calibration and validation")
    chosen = {g for g in groups if _score(g, salt) < fraction}
    if not chosen or chosen == set(groups):  # degenerate draw: deterministic fallback keeps both sides non-empty
        ordered = sorted(groups, key=lambda g: (_score(g, salt), g))
        chosen = {ordered[0]} if not chosen else set(ordered[:-1])
    return chosen


def make_split(units: Sequence[Unit], *, design: Design = "field", validation_fraction: float = 0.3, salt: str = "ricetwin-split-v1") -> Split:
    if not 0.0 < validation_fraction < 1.0:
        raise SplitError("validation_fraction must be in (0, 1)")
    ids = [u.observation_id for u in units]
    if len(set(ids)) != len(ids):
        raise SplitError("duplicate observation ids")
    if len({(u.field_id, u.season_id) for u in units}) != len(units):
        raise SplitError("more than one record for the same field and season: merge them first (daily rows are not split units)")
    farms_of_field: dict[str, set[str]] = {}
    for u in units:
        farms_of_field.setdefault(u.field_id, set()).add(u.farm_id)
    if any(len(v) > 1 for v in farms_of_field.values()):
        raise SplitError("a field is recorded under more than one farm")
    cal, val, exc = [], [], []
    if design in ("field", "farm", "season"):
        attr = _ATTR[design]
        chosen = _choose(sorted({getattr(u, attr) for u in units}), validation_fraction, salt, design)
        for u in units:
            (val if getattr(u, attr) in chosen else cal).append(u)
    elif design == "field_and_season":
        vf = _choose(sorted({u.field_id for u in units}), validation_fraction, salt, "field")
        vs = _choose(sorted({u.season_id for u in units}), validation_fraction, salt + "|season", "season")
        for u in units:
            f, s = u.field_id in vf, u.season_id in vs
            (val if (f and s) else cal if (not f and not s) else exc).append(u)
        if not cal or not val:
            raise SplitError("field_and_season: one side is empty after excluding mixed units; more fields or seasons are needed")
    else:  # pragma: no cover
        raise SplitError(f"unknown design {design!r}")
    notes = {"field": "Independent fields; the same seasons (weather years) occur on both sides.", "farm": "Independent farms and fields; seasons may repeat.",
             "season": "Independent seasons only: the SAME FIELDS appear on both sides (weaker; tests temporal transfer, not spatial).",
             "field_and_season": "Independent fields AND seasons; mixed units excluded (listed)."}
    s = Split(design=design, salt=salt, validation_fraction=validation_fraction, calibration=tuple(sorted(u.observation_id for u in cal)),
              validation=tuple(sorted(u.observation_id for u in val)), excluded=tuple(sorted(u.observation_id for u in exc)), independent_axes=INDEPENDENCE[design], note=notes[design])
    check_isolation(s, units)
    return s


def check_isolation(s: Split, units: Sequence[Unit]) -> None:
    """Raise if a record is lost or duplicated, or if any axis this design promises to be independent appears on both sides."""
    by_id = {u.observation_id: u for u in units}
    parts = (set(s.calibration), set(s.validation), set(s.excluded))
    if parts[0] & parts[1] or parts[0] & parts[2] or parts[1] & parts[2] or sum(map(len, parts)) != len(units) or set().union(*parts) != set(by_id):
        raise SplitError("records lost or present in more than one partition")
    cal, val = [by_id[i] for i in s.calibration], [by_id[i] for i in s.validation]
    for axis in s.independent_axes:
        both = {getattr(u, _ATTR[axis]) for u in cal} & {getattr(u, _ATTR[axis]) for u in val}
        if both:
            raise SplitError(f"{axis} leakage: {sorted(both)} in both calibration and validation")
