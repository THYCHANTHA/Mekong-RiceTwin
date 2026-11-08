"""NASA POWER parameter specifications used by this project.

Everything here was verified on 2026-11-08 against the official machine-readable dictionary
  GET https://power.larc.nasa.gov/api/system/manager/parameters?community=ag&temporal=daily
(saved with a hash in data/weather/<dataset>/parameter_metadata.json) and the POWER methodology pages
(docs/DATA_DICTIONARY.md lists the page for each statement).
"""
from __future__ import annotations

from dataclasses import dataclass

COMMUNITY = "AG"
TIME_STANDARD = "LST"  # explicit, recorded, verified against the response header; never silently UTC
FILL_VALUE_DOCUMENTED = -999.0  # response header "fill_value"; verified in every response


@dataclass(frozen=True)
class ParamSpec:
    code: str
    units: str  # exactly as returned by the AG daily API
    name: str
    definition: str
    kind: str  # "temperature" | "humidity" | "wind" | "radiation" | "precipitation" | "dewpoint"
    source_note: str
    native_resolution: str


_MET_RES = "0.5 deg lat x 0.625 deg lon (MERRA-2 native grid)"
_SOL_RES = "1 deg lat x 1 deg lon (CERES SYN1deg / GEWEX SRB native grid)"

PARAMETERS: dict[str, ParamSpec] = {
    "T2M_MAX": ParamSpec(
        "T2M_MAX", "C", "Temperature at 2 Meters Maximum",
        "The maximum hourly air (dry bulb) temperature at 2 meters above the surface of the earth in the period of interest.",
        "temperature", "POWER daily statistic of 24 hourly MERRA-2 values (GEOS-IT only near real time)", _MET_RES),
    "T2M_MIN": ParamSpec(
        "T2M_MIN", "C", "Temperature at 2 Meters Minimum",
        "The minimum hourly air (dry bulb) temperature at 2 meters above the surface of the earth in the period of interest.",
        "temperature", "POWER daily statistic of 24 hourly MERRA-2 values (GEOS-IT only near real time)", _MET_RES),
    "T2MDEW": ParamSpec(
        "T2MDEW", "C", "Dew/Frost Point at 2 Meters",
        "The dew/frost point temperature at 2 meters above the surface of the earth.",
        "dewpoint", "MERRA-2 source parameter, daily average of hourly values (average of hourly values per POWER FAQ)", _MET_RES),
    "RH2M": ParamSpec(
        "RH2M", "%", "Relative Humidity at 2 Meters",
        "The ratio of vapor pressure to the saturation vapor pressure with respect to a plane surface of pure water, expressed in percent.",
        "humidity", "POWER-derived from MERRA-2 pressure, temperature and specific humidity; daily average of hourly values", _MET_RES),
    "WS2M": ParamSpec(
        "WS2M", "m/s", "Wind Speed at 2 Meters",
        "The average of wind speed at 2 meters above the surface of the earth.",
        "wind", "POWER-derived parameter (dictionary source tag 'POWER'); derivation NOT described on the POWER pages read",
        "not stated by POWER for this parameter (derived; MERRA-2 grid assumed, unverified)"),
    "ALLSKY_SFC_SW_DWN": ParamSpec(
        "ALLSKY_SFC_SW_DWN", "MJ/m^2/day", "All Sky Surface Shortwave Downward Irradiance",
        "The total solar irradiance incident (direct plus diffuse) on a horizontal plane at the surface of the earth under all sky conditions.",
        "radiation", "CERES SYN1deg Ed4.2 (2001-01-01 to ~3-4 months before real time); FLASHFlux fills the most recent months", _SOL_RES),
    "PRECTOTCORR": ParamSpec(
        "PRECTOTCORR", "mm/day", "Precipitation Corrected",
        "The average MERRA-2 bias corrected total precipitation at the surface of the earth.",
        "precipitation", "MERRA-2 observationally corrected precipitation (PRECTOTCORR) per POWER methodology", _MET_RES),
}

# Parameters that the Day 3 pipeline requires to compute ETo plus rainfall
ETO_PARAMETERS = ("T2M_MAX", "T2M_MIN", "T2MDEW", "RH2M", "WS2M", "ALLSKY_SFC_SW_DWN", "PRECTOTCORR")
