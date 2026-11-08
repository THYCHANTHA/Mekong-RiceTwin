/**
 * PROFILING AID (Day 7). `/?hide=mist,palms` removes those scene parts so their cost can be measured (frontend/scripts/profile_scene.mjs).
 * With no `hide` parameter nothing changes. Recognised names: mist, haze, sway, palms, trees, huts, farmers, fringe, plants, sky, canals.
 */
export const PROFILE_PARTS = ['mist', 'haze', 'sway', 'palms', 'trees', 'huts', 'farmers', 'fringe', 'plants', 'sky', 'canals'] as const
export type ProfilePart = (typeof PROFILE_PARTS)[number]

export function parseHidden(search: string): ReadonlySet<ProfilePart> {
  const raw = new URLSearchParams(search).get('hide')
  const out = new Set<ProfilePart>()
  if (!raw) return out
  for (const name of raw.split(',').map((s) => s.trim())) if ((PROFILE_PARTS as readonly string[]).includes(name)) out.add(name as ProfilePart)
  return out
}

let cached: ReadonlySet<ProfilePart> | null = null

/** The parts hidden for this page load (read once). */
export function hiddenParts(): ReadonlySet<ProfilePart> {
  if (cached === null) cached = typeof window === 'undefined' ? new Set() : parseHidden(window.location.search)
  return cached
}
