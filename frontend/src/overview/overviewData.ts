/**
 * Day 13: the values on the Agricultural Overview. Every number is a contract field, a server metric, the server's economics result, or a sum / mean / ratio of
 * contract fields named in `source`. Nothing is estimated.
 */
import type { ScenarioOutcome } from '../contracts/comparisonApi'
import { transpirationDeficit } from '../twin/dailyTwin'
import { metricValue, transpirationAchieved } from '../lab/runMetrics'

const sum = (a: readonly number[], to = a.length - 1) => a.slice(0, to + 1).reduce((s, v) => s + v, 0)
const mean = (a: readonly number[]) => (a.length ? sum(a) / a.length : null)

export interface Figure {
  label: string
  value: number | null
  unit: string
  digits: number
  source: string
  note?: string
}

export interface Overview {
  crop: { plantingDate: string; dap: number; seasonDays: number; progressPct: number }
  weatherDay: Figure[]
  weatherSeason: Figure[]
  water: Figure[]
  production: Figure[]
}

export function overviewAt(o: ScenarioOutcome, i: number): Overview {
  const r = o.result
  const w = r.daily.weather
  const water = r.daily.water
  const dap = r.daily.crop.days_after_planting[i]
  const seasonDays = r.summary.season_length_days
  const inputToDate = sum(w.rain_mm, i) + sum(water.irrigation_to_field_mm, i)
  const deficit = transpirationDeficit(r, i)
  const achieved = transpirationAchieved(r)
  return {
    crop: { plantingDate: r.summary.planting_date, dap, seasonDays, progressPct: Math.min(100, (dap / seasonDays) * 100) },
    weatherDay: [
      { label: 'Max temperature', value: w.tmax_c[i], unit: '°C', digits: 1, source: 'daily.weather.tmax_c' },
      { label: 'Min temperature', value: w.tmin_c[i], unit: '°C', digits: 1, source: 'daily.weather.tmin_c' },
      { label: 'Rainfall', value: w.rain_mm[i], unit: 'mm', digits: 1, source: 'daily.weather.rain_mm' },
      { label: 'Reference ET (ETo)', value: w.eto_mm[i], unit: 'mm', digits: 1, source: 'daily.weather.eto_mm (FAO-56)' },
    ],
    weatherSeason: [
      { label: 'Mean max temperature', value: mean(w.tmax_c), unit: '°C', digits: 1, source: 'mean of daily.weather.tmax_c over the simulated days' },
      { label: 'Mean min temperature', value: mean(w.tmin_c), unit: '°C', digits: 1, source: 'mean of daily.weather.tmin_c over the simulated days' },
      { label: 'Season rainfall', value: sum(w.rain_mm), unit: 'mm', digits: 0, source: 'sum of daily.weather.rain_mm' },
      { label: 'Season ETo', value: sum(w.eto_mm), unit: 'mm', digits: 0, source: 'sum of daily.weather.eto_mm' },
    ],
    water: [
      { label: 'Standing water', value: water.ponded_water_mm[i], unit: 'mm', digits: 1, source: 'daily.water.ponded_water_mm' },
      { label: 'Soil water (profile)', value: water.soil_water_mm[i], unit: 'mm', digits: 0, source: 'daily.water.soil_water_mm' },
      { label: 'Water input to date', value: inputToDate, unit: 'mm', digits: 0, source: 'sum of rain_mm + irrigation_to_field_mm up to the selected day' },
      { label: 'Season water input', value: r.summary.rain_mm + r.summary.irrigation_to_field_mm, unit: 'mm', digits: 0, source: 'summary.rain_mm + summary.irrigation_to_field_mm' },
      { label: 'Transpiration achieved today', value: deficit === null ? null : (1 - deficit) * 100, unit: '%', digits: 0, source: 'transpiration_mm / transpiration_potential_mm', note: deficit === null ? 'no transpiring canopy' : undefined },
      { label: 'Transpiration achieved, season', value: achieved === null ? null : achieved * 100, unit: '%', digits: 0, source: 'sum(transpiration_mm) / sum(transpiration_potential_mm)' },
    ],
    production: [
      { label: 'Simulated dry yield', value: metricValue(o, 'dry_yield_t_ha'), unit: 't/ha', digits: 2, source: 'server metric dry_yield_t_ha', note: 'uncalibrated, potential-level' },
      { label: 'Biomass at harvest', value: metricValue(o, 'biomass_at_harvest_g_m2'), unit: 'g/m²', digits: 0, source: 'server metric biomass_at_harvest_g_m2' },
      { label: 'Biomass on the selected day', value: r.daily.crop.biomass_g_m2[i], unit: 'g/m²', digits: 0, source: 'daily.crop.biomass_g_m2' },
      { label: 'Water productivity (ET)', value: metricValue(o, 'et_water_productivity_kg_m3'), unit: 'kg/m³', digits: 2, source: 'server metric et_water_productivity_kg_m3 (dry yield / evapotranspiration)' },
      { label: 'Water productivity (rain + irrigation)', value: r.summary.water_productivity_kg_m3_rain_plus_irrigation, unit: 'kg/m³', digits: 2, source: 'summary.water_productivity_kg_m3_rain_plus_irrigation' },
    ],
  }
}
