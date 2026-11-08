import { useEffect, useRef, type ComponentRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Vector3 } from 'three'
import { PLOT_LAYOUTS } from '../../viz/plots'
import { farmState } from './farmTestHook'

export type CameraPreset = 'overview' | 'top' | 'plot'
export interface CameraRequest {
  preset: CameraPreset
  /** Changes on every button press so the same preset can be requested again. */
  nonce: number
  plotId: string | null
}

export const OVERVIEW_POSITION: [number, number, number] = [21, 7.5, 25]
const GOAL_EPS = 0.02

function goalFor(req: CameraRequest): { pos: Vector3; target: Vector3 } {
  if (req.preset === 'top') return { pos: new Vector3(0, 62, 0.01), target: new Vector3(0, 0, 0) }
  if (req.preset === 'plot') {
    const p = PLOT_LAYOUTS.find((l) => l.id === req.plotId) ?? PLOT_LAYOUTS[0]
    return { pos: new Vector3(p.centreX + 7, 6, p.centreZ + 12), target: new Vector3(p.centreX, 0.4, p.centreZ) }
  }
  return { pos: new Vector3(...OVERVIEW_POSITION), target: new Vector3(0, 0, 0) }
}

/** Orbit / pan / zoom camera with limits (never below the ground) and glide-to-preset buttons. */
export function FarmCamera({ request }: { request: CameraRequest }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const goal = useRef<{ pos: Vector3; target: Vector3 } | null>(null)

  useEffect(() => {
    goal.current = goalFor(request)
  }, [request])

  useFrame(({ camera }, dt) => {
    const c = controls.current
    const s = farmState()
    s.controlsPresent = !!c
    s.controlsEnabled = !!c?.enabled
    s.cameraPosition = [camera.position.x, camera.position.y, camera.position.z]
    const g = goal.current
    if (!c || !g) return
    const k = 1 - Math.exp(-6 * Math.min(dt, 0.1))
    camera.position.lerp(g.pos, k)
    c.target.lerp(g.target, k)
    c.update()
    if (camera.position.distanceTo(g.pos) < GOAL_EPS && c.target.distanceTo(g.target) < GOAL_EPS) goal.current = null
  })

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={4}
      maxDistance={90}
      maxPolarAngle={Math.PI / 2 - 0.05}
      onStart={() => {
        goal.current = null // the visitor took over: stop gliding
      }}
    />
  )
}
