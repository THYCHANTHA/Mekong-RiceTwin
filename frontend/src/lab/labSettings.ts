/**
 * Day 13: the Scenario Lab's user settings and how they become a `POST /api/comparisons` request. Only fields the comparison API supports are offered:
 * planting date, crop representation and which weather scenarios to run (NORMAL is always included as the reference). Irrigation is NOT a parameter of this
 * endpoint (all comparison scenarios are rainfed); irrigation strategies are evaluated in the Decision Lab. The request carries only what differs from the
 * server defaults, so an untouched lab sends `{}` exactly as before.
 */
import type { ComparisonReport, ComparisonRequestBody } from '../contracts/comparisonApi'
import type { EngineCrop, ScenarioId } from '../contracts/simulationApi'

export const DEFAULT_PLANTING = '2021-06-15' // server default (crop_engine/scenarios.py BASELINE_PLANTING)
export const PLANTING_MIN = '2019-01-01' // first day of the frozen NASA POWER dataset
export const PLANTING_MAX = '2023-06-15' // the API needs >= 200 days of weather after planting; the dataset ends 2023-12-31
export const ALL_SCENARIOS: readonly ScenarioId[] = ['normal', 'drought', 'excess_water']

export const CROP_LABEL: Record<EngineCrop, { name: string; note: string }> = {
  PaddyRice: { name: 'PaddyRice (calendar days)', note: 'fixed 104-day season; the documented default (ADR-001)' },
  PaddyRiceGDD: { name: 'PaddyRiceGDD (thermal time)', note: 'season length follows temperature (growing degree days)' },
}

export interface LabSettings {
  plantingDate: string
  engineCrop: EngineCrop
  scenarios: ScenarioId[]
}

export const DEFAULT_SETTINGS: LabSettings = { plantingDate: DEFAULT_PLANTING, engineCrop: 'PaddyRice', scenarios: [...ALL_SCENARIOS] }

/** null when valid; otherwise the reason (shown next to the control, and the run is not started). */
export function settingsError(s: LabSettings): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.plantingDate)) return 'Choose a planting date.'
  if (s.plantingDate < PLANTING_MIN || s.plantingDate > PLANTING_MAX) return `The planting date must be between ${PLANTING_MIN} and ${PLANTING_MAX} (the frozen weather covers 2019-2023 and a season needs 200 days of weather).`
  if (!s.scenarios.includes('normal')) return 'NORMAL is the reference and is always run.'
  return null
}

const canonical = (ids: readonly ScenarioId[]) => ALL_SCENARIOS.filter((id) => ids.includes(id))

/** The request for these settings: only non-default fields (economics are added by the caller). */
export function requestFor(s: LabSettings): ComparisonRequestBody {
  const body: ComparisonRequestBody = {}
  if (s.plantingDate !== DEFAULT_PLANTING) body.planting_date = s.plantingDate
  if (s.engineCrop !== 'PaddyRice') body.engine_crop = s.engineCrop
  const sc = canonical(s.scenarios)
  if (sc.length !== ALL_SCENARIOS.length) body.scenarios = sc
  return body
}

/** The settings a server report was produced with (read from the report itself, not from the form). */
export function settingsOfReport(r: ComparisonReport): LabSettings {
  return {
    plantingDate: r.request.planting_date ?? DEFAULT_PLANTING,
    engineCrop: r.request.engine_crop,
    scenarios: canonical(r.request.scenarios),
  }
}

export function sameSettings(a: LabSettings, b: LabSettings): boolean {
  return a.plantingDate === b.plantingDate && a.engineCrop === b.engineCrop && canonical(a.scenarios).join() === canonical(b.scenarios).join()
}

export function describeSettings(s: LabSettings): string {
  return `${s.plantingDate} · ${s.engineCrop} · ${canonical(s.scenarios).map((x) => x.toUpperCase().replace('_', ' ')).join(' / ')}`
}
