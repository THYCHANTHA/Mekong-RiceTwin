import type { SimulationResult } from '../contracts/simulationResult'
import { VISUAL } from './units'

/**
 * VISUAL CLASSIFICATION, not a simulated variable. The contract has no `crop_stage` field, so the stage is derived from fields it does have:
 *   seedling       : days after planting (DAP) before canopy cover first reaches 25 % of the season's peak canopy cover
 *   tillering      : from there until harvest-index build starts (summary.phenology.harvest_index_build_start_dap)
 *   reproductive   : from there until canopy senescence starts (summary.phenology.senescence_start_dap)
 *   ripening       : from senescence start to the last simulated day
 * The phenology milestones are themselves derived from the engine's daily outputs (docs/SCIENTIFIC_METHOD.md). Where a milestone is missing (null)
 * the stages after it are never entered. The thresholds are a drawing convention and say nothing about real cultivar morphology.
 */
export type VisualStage = 'seedling' | 'tillering' | 'reproductive' | 'ripening'
export const VISUAL_STAGES: readonly VisualStage[] = ['seedling', 'tillering', 'reproductive', 'ripening']

export const STAGE_LABEL: Record<VisualStage, string> = {
  seedling: 'Seedling',
  tillering: 'Tillering',
  reproductive: 'Reproductive development',
  ripening: 'Ripening',
}

export interface StageBoundaries {
  /** First DAP of tillering, reproductive and ripening (Infinity = never entered). Non-decreasing. */
  tilleringFromDap: number
  reproductiveFromDap: number
  ripeningFromDap: number
}

export function stageBoundaries(r: SimulationResult): StageBoundaries {
  const { canopy_cover_fraction: cc, days_after_planting: dap } = r.daily.crop
  const ph = r.summary.phenology
  const peak = ph.peak_canopy_cover_fraction
  let tillering = Number.POSITIVE_INFINITY
  if (peak > 0) {
    for (let i = 0; i < cc.length; i++) {
      if (cc[i] >= VISUAL.SEEDLING_CANOPY_FRACTION_OF_PEAK * peak) {
        tillering = dap[i]
        break
      }
    }
  }
  const repro = Math.max(tillering, ph.harvest_index_build_start_dap ?? ph.senescence_start_dap ?? Number.POSITIVE_INFINITY)
  const ripening = Math.max(repro, ph.senescence_start_dap ?? Number.POSITIVE_INFINITY)
  return { tilleringFromDap: tillering, reproductiveFromDap: repro, ripeningFromDap: ripening }
}

export function stageForDap(dap: number, b: StageBoundaries): VisualStage {
  if (dap >= b.ripeningFromDap) return 'ripening'
  if (dap >= b.reproductiveFromDap) return 'reproductive'
  if (dap >= b.tilleringFromDap) return 'tillering'
  return 'seedling'
}
