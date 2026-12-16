import { Component, Suspense, type ReactNode } from 'react'

/**
 * Day 20 (owner's decision): CC0 assets for a more realistic farm. Every file, its source, author, licence and processing is listed in
 * frontend/public/assets/cc0/SOURCES.md. The files are served from the app's own origin (public/), never fetched from a third party at run time.
 * If one cannot be loaded, the part that needs it falls back to the code-drawn version of Days 6-14 (AssetBoundary).
 */
const base = import.meta.env.BASE_URL
const at = (path: string) => `${base}assets/cc0/${path}`
const cambodiaAt = (path: string) => `${base}assets/cambodia/${path}`

export const CC0 = {
  skyBackground: at('sky/kloofendal_48d_partly_cloudy_puresky_4k.jpg'),
  skyLighting: at('sky/kloofendal_48d_partly_cloudy_puresky_1k.hdr'),
  mudGrey: at('textures/brown_mud_grey_512.jpg'),
  mudNormal: at('textures/brown_mud_nor_gl_512.jpg'),
  cracksMask: at('textures/mud_cracks_mask_1k.jpg'),
  cracksNormal: at('textures/mud_cracked_dry_03_nor_gl_512.jpg'),
  grass: at('textures/aerial_grass_rock_diff_1k.jpg'),
  grassNormal: at('textures/aerial_grass_rock_nor_gl_512.jpg'),
  personWoman: at('people/ual2_mannequin_f.glb'),
  personManWithClips: at('people/ual2_mannequin_m_farm.glb'),
} as const

export const CAMBODIA_PHOTO = cambodiaAt('cambodia-rice-fields.jpg')
export const CAMBODIA_WORKER_SPRITES = [
  cambodiaAt('workers/transplanting-worker-1.png'),
  cambodiaAt('workers/transplanting-worker-2.png'),
  cambodiaAt('workers/transplanting-worker-3.png'),
]

/** Which version of each asset-backed part is on screen: 'cc0' once its files are loaded, 'fallback' while loading or after a load error. */
export const assetStatus: Record<string, 'cc0' | 'fallback'> = {}

class LoadErrorBoundary extends Component<{ name: string; fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    assetStatus[this.props.name] = 'fallback'
    console.warn(`3D asset "${this.props.name}" could not be loaded; the code-drawn version is shown instead:`, error.message)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** Renders `children` (which load CC0 files and suspend) and shows `fallback`, the code-drawn version, while they load or if they fail. */
export function AssetBoundary({ name, fallback, children }: { name: string; fallback: ReactNode; children: ReactNode }) {
  return (
    <LoadErrorBoundary name={name} fallback={fallback}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </LoadErrorBoundary>
  )
}
