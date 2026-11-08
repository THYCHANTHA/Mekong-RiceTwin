import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import type { SimulationResult } from '../contracts/simulationResult'
import { buildSceneState, type SceneState } from '../viz/sceneState'
import { initialTimeline, timelineReducer, type TimelineAction, type TimelineState } from './timeline'

interface Simulation {
  result: SimulationResult
  timeline: TimelineState
  dispatch: (a: TimelineAction) => void
  /** The ONE selected-day state every visual component consumes. */
  scene: SceneState
  selectedPlot: string | null
  selectPlot: (id: string | null) => void
}

const Ctx = createContext<Simulation | null>(null)

/** Longest wall-clock step fed to the timeline, so a stalled tab does not jump the season forward. */
const MAX_TICK_SECONDS = 0.25

export function SimulationProvider({ result, children }: { result: SimulationResult; children: ReactNode }) {
  const [timeline, dispatch] = useReducer(timelineReducer, result.daily.dates.length, initialTimeline)
  const [selectedPlot, selectPlot] = useState<string | null>(null)
  const scene = useMemo(() => buildSceneState(result, timeline.index), [result, timeline.index])

  useEffect(() => {
    if (!timeline.playing) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      dispatch({ type: 'tick', seconds: Math.min((now - last) / 1000, MAX_TICK_SECONDS) })
      last = now
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [timeline.playing])

  const value = useMemo<Simulation>(() => ({ result, timeline, dispatch, scene, selectedPlot, selectPlot }), [result, timeline, scene, selectedPlot])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useSimulation(): Simulation {
  const v = useContext(Ctx)
  if (!v) throw new Error('useSimulation must be used inside <SimulationProvider>')
  return v
}
