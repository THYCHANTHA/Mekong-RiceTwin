/** Day 16: true when the operating system asks for reduced motion. Decorative scene animation (wind sway, ripples, mist drift, idle figures) is then held still. */
let cached: boolean | null = null
export function prefersReducedMotion(): boolean {
  if (cached === null) cached = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return cached
}
