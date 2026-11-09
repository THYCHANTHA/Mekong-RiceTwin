"""Classification of rice statistics. Categories are NEVER merged: aromatic vs non-aromatic vs sticky, wet vs dry season vs whole year,
paddy (rough, in the husk) vs milled vs dry matter, and the moisture basis. A label that cannot be classified is rejected, not guessed."""
from __future__ import annotations

import re
from typing import Literal

RiceType = Literal["non_aromatic_paddy", "aromatic_paddy", "sticky_paddy", "all_rice", "model_generic_paddy"]
Season = Literal["wet_season", "dry_season", "agricultural_year_all_seasons", "model_single_wet_season"]
YieldBasis = Literal["paddy_as_reported", "paddy_rough_rice", "milled_rice", "dry_matter_0pct_moisture", "grain_at_stated_moisture"]
MoistureBasis = Literal["unknown", "stated"]


class ClassificationError(ValueError):
    """A label does not match any defined category."""


_RICE_PATTERNS: tuple[tuple[str, RiceType], ...] = (
    (r"^non[\s-]*aromatic\s+(paddy|rice)", "non_aromatic_paddy"),
    (r"^(aromatic|fragrant)\s+(paddy|rice)", "aromatic_paddy"),
    (r"^(sticky|glutinous)\s+(paddy|rice)", "sticky_paddy"),
)


def classify_rice_type(label: str) -> RiceType:
    t = " ".join(str(label).strip().lower().split())
    for pattern, kind in _RICE_PATTERNS:
        if re.search(pattern, t):
            return kind
    raise ClassificationError(f"cannot classify rice type of {label!r}; categories are non-aromatic, aromatic, sticky (never merged)")


def classify_yield_basis(label: str) -> YieldBasis:
    t = str(label).strip().lower()
    if "milled" in t:
        return "milled_rice"
    if "rough" in t:
        return "paddy_rough_rice"
    if "dry matter" in t or "dryyield" in t.replace(" ", ""):
        return "dry_matter_0pct_moisture"
    if "moisture" in t:
        return "grain_at_stated_moisture"
    if "paddy" in t or "quantity harvested" in t:
        return "paddy_as_reported"
    raise ClassificationError(f"cannot classify yield basis of {label!r}")


def classify_season(label: str) -> Season:
    t = str(label).strip().lower()
    if "wet" in t or "rainy" in t:
        return "wet_season"
    if "dry season" in t:
        return "dry_season"
    if "12-month" in t or "reference period" in t or "agricultural year" in t or "all seasons" in t:
        return "agricultural_year_all_seasons"
    raise ClassificationError(f"cannot classify season of {label!r}")
