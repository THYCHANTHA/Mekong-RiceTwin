/** DISPLAY formatting only. Never feeds back into any computation. */
export const fmtMm = (v: number): string => `${v.toFixed(1)} mm`
export const fmtFractionPct = (v: number): string => `${(v * 100).toFixed(0)} %`
export const fmtGm2 = (v: number): string => `${v.toFixed(0)} g/m²`
export const fmtTha = (v: number): string => `${v.toFixed(2)} t/ha`

const DATE_FMT = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

/** ISO date (yyyy-mm-dd) -> "15 Jun 2030", rendered in UTC so the time zone of the visitor cannot shift the day. */
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return DATE_FMT.format(new Date(Date.UTC(y, m - 1, d)))
}
