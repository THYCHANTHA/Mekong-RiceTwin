import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CHART_KEYS_HINT, nextIndexForKey } from '../a11y/chartKeys'
import { dateTicks, fmtNumber, linePath, linearScale, nearestIndex, niceTicks, valueDomain } from '../lab/chartMath'
import { STAGE_LABEL } from '../viz/stage'
import type { StageBand } from './dailyTwin'

export interface DailySeries {
  id: string
  label: string
  values: ReadonlyArray<number | null>
  /** CSS colour (palette variable). */
  color: string
  kind?: 'line' | 'bar'
  dash?: string
}

interface Props {
  testId: string
  title: string
  unit: string
  /** One sentence for screen readers and the caption: what the chart shows. */
  description: string
  dates: readonly string[]
  series: readonly DailySeries[]
  selectedIndex: number
  onSelectIndex?: (i: number) => void
  stageBands?: readonly StageBand[]
  zero?: boolean
  digits?: number
  /** Day 13: label for position i instead of a calendar date (e.g. 'DAP 30' when runs with different planting dates are aligned). */
  xLabel?: (i: number) => string
}

const W = 640
const H = 220
const M = { l: 48, r: 26, t: 12, b: 28 }
const PW = W - M.l - M.r
const PH = H - M.t - M.b
/** About `count` evenly spaced indices including the first and the last. */
function evenTicks(n: number, count: number): number[] {
  if (n <= 0) return []
  const out: number[] = []
  for (let k = 0; k < Math.min(count, n); k++) {
    const i = Math.round((k * (n - 1)) / Math.max(1, Math.min(count, n) - 1))
    if (out[out.length - 1] !== i) out.push(i)
  }
  return out
}

const STAGE_FILL: Record<string, string> = { seedling: 'var(--seedling)', tillering: 'var(--tillering)', reproductive: 'var(--reproductive)', ripening: 'var(--ripening)' }

/**
 * Several variables of ONE simulation over the season: lines and daily bars on one value axis, the selected day marked, the derived visual stages as a faint
 * background (labelled in the legend as a display convention). Hover shows the day's values; a click selects that day for the whole page (3D farm, timeline,
 * panels). A missing value is a gap, never zero.
 */
export function DailyChart({ testId, title, unit, description, dates, series, selectedIndex, onSelectIndex, stageBands, zero = true, digits = 1, xLabel }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const n = dates.length
  const geo = useMemo(() => {
    const dom = valueDomain(series.map((s) => s.values), { zero })
    const { ticks, domain } = niceTicks(dom.min, dom.max, 4)
    const x = linearScale([0, Math.max(1, n - 1)], [0, PW])
    const y = linearScale(domain, [PH, 0])
    const barW = Math.max(1, (PW / Math.max(1, n)) * 0.7)
    const bars = series.filter((s) => s.kind === 'bar')
    const lines = series.filter((s) => s.kind !== 'bar').map((s) => ({ s, d: linePath(s.values, (i) => x.map(i), (v) => y.map(v)) }))
    const half = n > 1 ? PW / (n - 1) / 2 : PW / 2 // stage bands span half a day on each side, so adjacent bands meet without a gap
    const xt = xLabel ? evenTicks(n, 6).map((i) => ({ index: i, label: xLabel(i) })) : dateTicks(dates, 6)
    return { dom, ticks, x, y, barW, bars, lines, half, xt, y0: y.map(Math.max(domain[0], 0)) }
  }, [series, dates, zero, n, xLabel])
  const at = (i: number) => (xLabel ? xLabel(i) : dates[i])

  const shown = hover ?? (selectedIndex >= 0 && selectedIndex < n ? selectedIndex : null)
  const indexAt = (e: { clientX: number; currentTarget: SVGRectElement }): number | null => {
    const r = e.currentTarget.getBoundingClientRect()
    return r.width ? nearestIndex(((e.clientX - r.left) / r.width) * PW, geo.x, n) : null
  }
  const fmt = (v: number | null | undefined) => (v === null || v === undefined ? 'not available' : `${fmtNumber(v, digits)} ${unit}`)
  const nBars = geo.bars.length
  const hintId = useId()
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (!onSelectIndex) return
    const k = nextIndexForKey(e.key, selectedIndex, n)
    if (k === null) return
    e.preventDefault()
    onSelectIndex(k)
  }

  return (
    <figure className="chart twin-chart" data-testid={testId} tabIndex={onSelectIndex ? 0 : undefined} onKeyDown={onKey} aria-describedby={onSelectIndex ? hintId : undefined}>
      {onSelectIndex && (
        <span id={hintId} className="visually-hidden">
          {CHART_KEYS_HINT}
        </span>
      )}
      <figcaption className="chart-title">
        {title} <span className="chart-unit">({unit})</span>
      </figcaption>
      {geo.dom.empty ? (
        <p className="chart-empty" data-testid={`${testId}-empty`}>
          No data available for this chart.
        </p>
      ) : (
        <div className="chart-wrap">
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${description}`} className="chart-svg">
            <g transform={`translate(${M.l},${M.t})`}>
              {stageBands?.map((b) => (
                <rect key={`${b.stage}-${b.from}`} x={Math.max(0, geo.x.map(b.from) - geo.half)} y={0} width={Math.min(PW, geo.x.map(b.to) + geo.half) - Math.max(0, geo.x.map(b.from) - geo.half)} height={PH} fill={STAGE_FILL[b.stage]} opacity={0.13} data-testid={`${testId}-band-${b.stage}`} />
              ))}
              {geo.ticks.map((t) => (
                <g key={t}>
                  <line x1={0} x2={PW} y1={geo.y.map(t)} y2={geo.y.map(t)} className="grid" />
                  <text x={-8} y={geo.y.map(t) + 4} textAnchor="end" className="tick">
                    {fmtNumber(t, digits)}
                  </text>
                </g>
              ))}
              {geo.xt.map((t) => (
                <text key={t.index} x={geo.x.map(t.index)} y={PH + 18} textAnchor="middle" className="tick">
                  {t.label}
                </text>
              ))}
              {geo.bars.map((s, k) => (
                <g key={s.id} data-testid={`${testId}-bars-${s.id}`} fill={s.color}>
                  {s.values.map((v, i) =>
                    v === null || v <= 0 ? null : (
                      <rect key={i} x={geo.x.map(i) - geo.barW / 2 + (k * geo.barW) / nBars} width={geo.barW / nBars} y={geo.y.map(v)} height={Math.max(0.5, geo.y0 - geo.y.map(v))} />
                    ),
                  )}
                </g>
              ))}
              {geo.lines.map(({ s, d }) => (
                <path key={s.id} d={d} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dash || undefined} strokeLinecap="round" strokeLinejoin="round" data-testid={`${testId}-line-${s.id}`} />
              ))}
              {shown !== null && <line x1={geo.x.map(shown)} x2={geo.x.map(shown)} y1={0} y2={PH} className={hover !== null ? 'cursor' : 'marker'} data-testid={`${testId}-marker`} data-index={shown} />}
              <rect
                x={0}
                y={0}
                width={PW}
                height={PH}
                fill="transparent"
                onPointerMove={(e: PointerEvent<SVGRectElement>) => {
                  const i = indexAt(e)
                  if (i !== null) setHover(i)
                }}
                onPointerLeave={() => setHover(null)}
                onClick={(e) => {
                  const i = indexAt(e)
                  if (i !== null && onSelectIndex) onSelectIndex(i)
                }}
                style={{ cursor: onSelectIndex ? 'pointer' : 'default' }}
                data-testid={`${testId}-plot`}
              />
            </g>
          </svg>
          {hover !== null && (
            <div className="tooltip" role="tooltip" style={{ left: `${((M.l + geo.x.map(hover)) / W) * 100}%` }} data-testid={`${testId}-tooltip`}>
              <strong>{at(hover)}</strong>
              {series.map((s) => (
                <div key={s.id}>
                  {s.label}: {fmt(s.values[hover])}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <ul className="legend" aria-label={`Legend: ${title}`}>
        {series.map((s) => (
          <li key={s.id}>
            <svg width="22" height="10" aria-hidden="true">
              {s.kind === 'bar' ? <rect x="5" y="0" width="12" height="10" fill={s.color} /> : <line x1="0" x2="22" y1="5" y2="5" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash || undefined} />}
            </svg>
            {s.label}
          </li>
        ))}
        {stageBands && stageBands.length > 0 && <li className="legend-note">Shaded: derived visual stage ({stageBands.map((b) => STAGE_LABEL[b.stage]).join(' → ')}), a display convention</li>}
      </ul>
      <p className="readout" data-testid={`${testId}-readout`} data-index={shown ?? ''}>
        {shown === null ? 'Select a day.' : `${at(shown)}: ${series.map((s) => `${s.label} ${fmt(s.values[shown])}`).join(' · ')}`}
      </p>
    </figure>
  )
}
