import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DoubleSide, MeshStandardMaterial, Object3D, Vector3, type InstancedMesh } from 'three'
import { sharedHillGeometries } from './riceGeometry'
import { farmState } from './farmTestHook'
import { hash01 } from '../../viz/hash'
import { HILL_SPACING, type PlotLayout } from '../../viz/plots'
import type { VisualStage } from '../../viz/stage'
import { hiddenParts } from '../../viz/profileFlags'
import { prefersReducedMotion } from '../../a11y/motion'

const MARGIN = 0.4

/** Hill centres of one plot on a regular transplanting grid (HILL_SPACING apart), with a small deterministic jitter. */
export function hillPositions(layout: PlotLayout): Array<{ x: number; z: number; k: number }> {
  const nx = Math.floor((layout.widthX - 2 * MARGIN) / HILL_SPACING) + 1
  const nz = Math.floor((layout.depthZ - 2 * MARGIN) / HILL_SPACING) + 1
  const x0 = layout.centreX - ((nx - 1) * HILL_SPACING) / 2
  const z0 = layout.centreZ - ((nz - 1) * HILL_SPACING) / 2
  const out: Array<{ x: number; z: number; k: number }> = []
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const k = i * nz + j
      out.push({ x: x0 + i * HILL_SPACING + (hash01(k, 5 + layout.index) - 0.5) * 0.08, z: z0 + j * HILL_SPACING + (hash01(k, 9 + layout.index) - 0.5) * 0.08, k })
    }
  return out
}

interface Props {
  layout: PlotLayout
  stage: VisualStage
  /** Visual scale from the canopy mapping (0.45..1). */
  plantScale: number
  /** 0..1 development indicator: a fully developed crop is drawn slightly darker. */
  biomassFraction: number
  /** Day 14: 1 - Tr/Tr,potential (engine); leaves shift toward yellow-grey with water stress (display mapping). */
  waterStress?: number
}

/** Day 14 display mapping of water stress onto the leaf colour multiplier: green and blue are reduced, so stressed leaves look yellow-grey. */
export function stressTint(stress: number, biomassFraction: number): [number, number, number] {
  const s = Math.min(1, Math.max(0, stress))
  const dark = 1 - 0.18 * Math.min(1, Math.max(0, biomassFraction))
  return [dark, dark * (1 - 0.12 * s), dark * (1 - 0.55 * s)]
}

/**
 * All rice hills of one plot as ONE InstancedMesh (one draw call per plot, regardless of the number of hills). The geometry is chosen by the
 * visual stage; the per-instance scale comes from canopy cover. Raycasting is disabled: plots are selected through PlotSelector, not by testing
 * every plant.
 */
export function RicePlants({ layout, stage, plantScale, biomassFraction, waterStress = 0 }: Props) {
  const geoms = sharedHillGeometries()
  const hills = useMemo(() => hillPositions(layout), [layout])
  const time = useMemo(() => ({ value: 0 }), [])
  const material = useMemo(() => {
    const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.85, metalness: 0 })
    // Wind sway on the GPU: each hill sways with its own phase, more at the tips (height squared). Cosmetic only.
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time
      shader.uniforms.uSway = { value: hiddenParts().has('sway') || prefersReducedMotion() ? 0 : 1 }
      shader.vertexShader =
        'uniform float uTime;\nuniform float uSway;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float swayH = max(position.y, 0.0);
          vec4 hillOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float swayPhase = hillOrigin.x * 0.7 + hillOrigin.z * 0.5;
          transformed.x += sin(uTime * 1.7 + swayPhase) * uSway * 0.05 * swayH * swayH;
          transformed.z += cos(uTime * 1.3 + swayPhase * 1.2) * uSway * 0.04 * swayH * swayH;`,
        )
    }
    m.customProgramCacheKey = () => 'rice-sway-v2'
    return m
  }, [time])
  useEffect(() => () => material.dispose(), [material])
  const mesh = useRef<InstancedMesh>(null)
  const hidePlants = hiddenParts().has('plants')
  const variation = useMemo(() => new Color(), [])

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const o = new Object3D()
    hills.forEach((h, idx) => {
      const sxz = plantScale * (0.9 + 0.2 * hash01(h.k, 31))
      const sy = plantScale * (0.88 + 0.24 * hash01(h.k, 37))
      o.position.set(h.x, 0, h.z)
      o.rotation.set(0, hash01(h.k, 41) * Math.PI * 2, 0)
      o.scale.set(sxz, sy, sxz)
      o.updateMatrix()
      m.setMatrixAt(idx, o.matrix)
      // Natural variation between hills (decorative, deterministic): slight brightness and green differences.
      const b = 0.9 + 0.18 * hash01(h.k, 53)
      variation.setRGB(b, b * (0.96 + 0.08 * hash01(h.k, 59)), b)
      m.setColorAt(idx, variation)
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [hills, plantScale, stage])

  useLayoutEffect(() => {
    // A fully developed crop is drawn up to 18 % darker (biomass share); water stress shifts the leaves toward yellow-grey (Day 14). Both documented display mappings.
    const [r, g, b] = stressTint(waterStress, biomassFraction)
    material.color = new Color(r, g, b)
  }, [material, biomassFraction, waterStress])

  const tmp = useMemo(() => new Vector3(), [])
  useFrame(({ clock }) => {
    time.value = clock.elapsedTime
    const m = mesh.current
    if (!m || layout.index !== 0) return
    const s = farmState()
    s.plantStage = (m.geometry.userData.stage as string | undefined) ?? null
    s.plantInstances = m.count
    const mat = new Object3D()
    const mx = m.instanceMatrix
    mat.matrix.fromArray(mx.array as Float32Array, 0)
    tmp.setFromMatrixScale(mat.matrix)
    s.plantScaleY = tmp.y
    s.plantStressTint = waterStress
  })

  const geometry = geoms[stage]
  return <instancedMesh key={stage} ref={mesh} visible={!hidePlants} name={`plants-${layout.id}`} args={[geometry, material, hills.length]} frustumCulled={false} castShadow raycast={() => null} />
}
