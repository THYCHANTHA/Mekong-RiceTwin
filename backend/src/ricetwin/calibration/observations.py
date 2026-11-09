"""Contract for FUTURE Cambodian field observations (Level 3 evidence). No observation exists yet; nothing here is populated with measurements.

Privacy: fields are identified by a pseudonymous id; no names, phone numbers or national ids are collected. Coordinates are optional and, when given, are
flagged `protected` (never published, never committed). Every quantity carries its unit in the field name; a measured value without its method and date is rejected.
"""
from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from ricetwin.calibration.geography import validate_province

OBSERVATION_SCHEMA_VERSION = "1.0.0"
PSEUDONYM = r"^[A-Z]{2,6}-[0-9A-Z]{3,12}$"  # e.g. FLD-0001, OBS-A7K2: no personal data inside an id


class _Frozen(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


VerificationStatus = Literal["unverified", "supervisor_checked", "independently_verified", "rejected"]
DataSourceKind = Literal["field_measurement", "farmer_recall", "weather_station", "remote_sensing", "laboratory", "other"]


class Provenance(_Frozen):
    observer_pseudonym: str = Field(pattern=PSEUDONYM)
    observation_date: date
    measurement_method: str = Field(min_length=3)
    data_source: DataSourceKind
    verification_status: VerificationStatus = "unverified"
    synthetic: bool = False  # True ONLY for software-test fixtures; such records can never be used as evidence
    notes: str | None = None


class ProtectedCoordinates(_Frozen):
    """Exact field location. PROTECTED: never published, never committed; a published dataset must drop or coarsen it."""

    latitude: float = Field(ge=9.5, le=15.0)  # Cambodia bounding box (approx.), so a swapped or foreign coordinate is rejected
    longitude: float = Field(ge=102.0, le=108.0)
    protected: Literal[True] = True


class FieldSite(_Frozen):
    field_id: str = Field(pattern=PSEUDONYM)
    province: str
    district: str = Field(min_length=2)
    commune: str = Field(min_length=2)
    coordinates: ProtectedCoordinates | None = None
    field_area_ha: float = Field(gt=0, le=1000)
    soil_classification: str | None = None
    soil_classification_system: str | None = None  # e.g. "CASC (Crocker)", "WRB", "local name"

    @model_validator(mode="after")
    def _province(self) -> "FieldSite":
        validate_province(self.province)
        if (self.soil_classification is None) != (self.soil_classification_system is None):
            raise ValueError("soil_classification and soil_classification_system go together")
        return self


class Crop(_Frozen):
    rice_type: Literal["non_aromatic", "aromatic", "sticky"]
    variety: str = Field(min_length=1)
    seed_source: Literal["own_saved", "exchanged", "purchased_certified", "purchased_uncertified", "government_or_ngo", "unknown"]
    planting_method: Literal["transplanted", "broadcast_wet", "broadcast_dry", "drill_seeded", "other"]
    growing_season: Literal["wet_season", "dry_season", "recession", "other"]
    planting_date: date  # sowing (nursery or direct seeding)
    transplanting_date: date | None = None
    harvest_date: date | None = None

    @model_validator(mode="after")
    def _dates(self) -> "Crop":
        if self.planting_method == "transplanted" and self.transplanting_date is None:
            raise ValueError("transplanted crops need a transplanting_date")
        if self.planting_method != "transplanted" and self.transplanting_date is not None:
            raise ValueError("transplanting_date given for a crop that was not transplanted")
        if self.transplanting_date and self.transplanting_date < self.planting_date:
            raise ValueError("transplanting before sowing")
        last = self.transplanting_date or self.planting_date
        if self.harvest_date and self.harvest_date <= last:
            raise ValueError("harvest must be after sowing/transplanting")
        if self.harvest_date and (self.harvest_date - self.planting_date).days > 240:
            raise ValueError("season longer than 240 days: check the dates")
        return self


class WeatherDay(_Frozen):
    date: date
    rainfall_mm: float | None = Field(default=None, ge=0, le=500)
    tmin_c: float | None = Field(default=None, ge=5, le=40)
    tmax_c: float | None = Field(default=None, ge=10, le=48)
    solar_radiation_mj_m2_day: float | None = Field(default=None, ge=0, le=40)
    relative_humidity_pct: float | None = Field(default=None, ge=0, le=100)
    wind_speed_2m_m_s: float | None = Field(default=None, ge=0, le=40)
    source: DataSourceKind

    @model_validator(mode="after")
    def _t(self) -> "WeatherDay":
        if self.tmin_c is not None and self.tmax_c is not None and self.tmin_c > self.tmax_c:
            raise ValueError("tmin above tmax")
        return self


class IrrigationEventObs(_Frozen):
    date: date
    amount_mm: float = Field(gt=0, le=300)
    amount_method: Literal["flow_meter", "pump_hours_x_rate", "depth_gauge_change", "farmer_estimate"]


class WaterObservation(_Frozen):
    date: date
    ponding_depth_mm: float | None = Field(default=None, ge=0, le=1000)
    drainage_event: bool | None = None
    soil_moisture_m3_m3: float | None = Field(default=None, ge=0, le=0.7)
    soil_moisture_depth_m: float | None = Field(default=None, gt=0, le=2)
    method: str = Field(min_length=3)

    @model_validator(mode="after")
    def _depth(self) -> "WaterObservation":
        if (self.soil_moisture_m3_m3 is None) != (self.soil_moisture_depth_m is None):
            raise ValueError("soil moisture needs its measurement depth")
        if all(v is None for v in (self.ponding_depth_mm, self.drainage_event, self.soil_moisture_m3_m3)):
            raise ValueError("a water observation must contain at least one measured quantity")
        return self


class DevelopmentObservation(_Frozen):
    date: date
    crop_stage: Literal["seedling", "tillering", "panicle_initiation", "booting", "heading", "flowering", "milk", "dough", "mature"]
    canopy_cover_fraction: float | None = Field(default=None, ge=0, le=1)
    canopy_cover_method: str | None = None
    biomass_dry_g_m2: float | None = Field(default=None, ge=0, le=5000)
    biomass_sample_area_m2: float | None = Field(default=None, gt=0, le=100)
    plant_height_cm: float | None = Field(default=None, gt=0, le=250)

    @model_validator(mode="after")
    def _pairs(self) -> "DevelopmentObservation":
        if (self.canopy_cover_fraction is None) != (self.canopy_cover_method is None):
            raise ValueError("canopy cover needs its method (and vice versa)")
        if (self.biomass_dry_g_m2 is None) != (self.biomass_sample_area_m2 is None):
            raise ValueError("biomass needs its sample area (and vice versa)")
        return self


class Harvest(_Frozen):
    harvest_date: date
    harvested_area_m2: float = Field(gt=0, le=1e7)
    paddy_grain_weight_kg: float = Field(gt=0)
    moisture_pct: float = Field(gt=0, lt=40)  # REQUIRED: a paddy weight without its moisture content cannot be compared with dry matter
    moisture_method: Literal["grain_moisture_meter", "oven_dry", "other"]
    measurement_method: Literal["crop_cut", "whole_field_weighed", "farmer_estimate"]
    crop_cut_sample_count: int | None = Field(default=None, ge=1, le=100)

    @model_validator(mode="after")
    def _cut(self) -> "Harvest":
        if self.measurement_method == "crop_cut" and self.crop_cut_sample_count is None:
            raise ValueError("crop-cut harvests need the number of samples")
        return self

    @property
    def yield_t_ha_at_measured_moisture(self) -> float:
        return (self.paddy_grain_weight_kg / 1000.0) / (self.harvested_area_m2 / 10_000.0)

    def yield_t_ha_at(self, moisture_pct: float) -> float:
        from ricetwin.calibration.units import convert_moisture
        return convert_moisture(self.yield_t_ha_at_measured_moisture, self.moisture_pct, moisture_pct)


class MissingData(_Frozen):
    item: str
    reason: Literal["not_measured", "instrument_failure", "access_problem", "refused", "lost", "other"]


class FieldSeasonObservation(_Frozen):
    """One field in one growing season: the unit of calibration/validation splitting."""

    schema_version: Literal["1.0.0"] = "1.0.0"
    observation_id: str = Field(pattern=PSEUDONYM)
    farm_pseudonym: str = Field(pattern=PSEUDONYM)
    season_id: str = Field(pattern=r"^\d{4}-(WS|DS|RS)$")  # e.g. 2026-WS (wet), 2027-DS (dry)
    field: FieldSite
    crop: Crop
    weather: tuple[WeatherDay, ...] = ()
    irrigation: tuple[IrrigationEventObs, ...] = ()
    water: tuple[WaterObservation, ...] = ()
    development: tuple[DevelopmentObservation, ...] = ()
    harvest: Harvest | None = None
    provenance: Provenance
    missing: tuple[MissingData, ...] = ()

    @model_validator(mode="after")
    def _consistent(self) -> "FieldSeasonObservation":
        season = {"WS": "wet_season", "DS": "dry_season", "RS": "recession"}[self.season_id[-2:]]
        if self.crop.growing_season != season:
            raise ValueError(f"season_id {self.season_id} does not match crop.growing_season {self.crop.growing_season}")
        start, end = self.crop.planting_date, self.crop.harvest_date or self.crop.planting_date
        for group in (self.irrigation, self.water, self.development, self.weather):
            dates = [x.date for x in group]
            if len(set(dates)) != len(dates):
                raise ValueError("duplicate dates in a daily observation series")
        for e in (*self.irrigation, *self.water, *self.development):
            if e.date < start or (self.crop.harvest_date and e.date > end):
                raise ValueError(f"observation on {e.date} is outside the season {start}..{end}")
        if self.harvest is not None:
            if self.crop.harvest_date is None or self.harvest.harvest_date != self.crop.harvest_date:
                raise ValueError("harvest.harvest_date must equal crop.harvest_date")
            if self.harvest.harvested_area_m2 > self.field.field_area_ha * 10_000.0 * 1.0001:
                raise ValueError("harvested area larger than the field")
        elif not any(m.item == "harvest" for m in self.missing):
            raise ValueError("no harvest record and no 'harvest' entry in missing: declare it as missing explicitly")
        return self
