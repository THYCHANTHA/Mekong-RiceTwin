import { useSimulation } from '../sim/SimulationContext'

/** The ONE selected day of the lab (shared with the 3D scene, the date display and the inspector) and a way for a chart to change it. Must be used inside a SimulationProvider. */
export function useLabSelection(): { date: string; select: (iso: string) => void } {
  const { scene, result, dispatch } = useSimulation()
  return {
    date: scene.scientific.date,
    select: (iso: string) => {
      const i = result.daily.dates.indexOf(iso)
      if (i >= 0) dispatch({ type: 'select', index: i }) // a date the ACTIVE scenario has no record for is ignored, never mapped to another position
    },
  }
}
