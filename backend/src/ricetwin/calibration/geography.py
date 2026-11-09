"""Cambodian administrative names used by the NIS CAS tabulations (25 capital/provinces and the four agro-ecological zones).
Validation is exact after whitespace normalisation; spelling variants are mapped explicitly, never fuzzily."""
from __future__ import annotations

PROVINCES: tuple[str, ...] = (
    "Banteay Meanchey", "Battambang", "Kampong Cham", "Kampong Chhnang", "Kampong Speu", "Kampong Thom", "Kampot", "Kandal", "Koh Kong", "Kratie",
    "Mondul Kiri", "Phnom Penh", "Preah Vihear", "Prey Veng", "Pursat", "Ratanak Kiri", "Siem Reap", "Preah Sihanouk", "Stung Treng", "Svay Rieng",
    "Takeo", "Oddar Meanchey", "Kep", "Pailin", "Tboung Khmum",
)
ZONES: tuple[str, ...] = ("Plain Zone", "Tonle Sap Lake Zone", "Coastal Zone", "Plateau and Mountainous Zone")
COUNTRY = "Cambodia"
# Spellings seen in the NIS files -> canonical name (explicit, reviewable).
ALIASES = {"Siemreap": "Siem Reap", "Kratie ": "Kratie", "Plateau and Mountainous zone": "Plateau and Mountainous Zone", "Tbong Khmum": "Tboung Khmum",
           "Mondulkiri": "Mondul Kiri", "Ratanakiri": "Ratanak Kiri", "Otdar Meanchey": "Oddar Meanchey", "Sihanoukville": "Preah Sihanouk"}

# The project's study site (Day 4, verified): Prey Veng province / Svay Antor district / Angkor Tret commune.
STUDY_SITE = {"province": "Prey Veng", "district": "Svay Antor", "commune": "Angkor Tret", "zone": "Plain Zone"}


class GeographyError(ValueError):
    """Unknown administrative unit."""


def canonical(name: str) -> str:
    n = " ".join(str(name).split())
    return ALIASES.get(n, ALIASES.get(str(name), n))


def level_of(name: str) -> str:
    n = canonical(name)
    if n == COUNTRY:
        return "country"
    if n in ZONES:
        return "zone"
    if n in PROVINCES:
        return "province"
    raise GeographyError(f"{name!r} is not Cambodia, a CAS zone or one of the 25 provinces")


def validate_province(name: str) -> str:
    n = canonical(name)
    if n not in PROVINCES:
        raise GeographyError(f"{name!r} is not one of the 25 Cambodian capital/provinces")
    return n
