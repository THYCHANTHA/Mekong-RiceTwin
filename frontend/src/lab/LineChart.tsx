import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { CHART_KEYS_HINT, nextIndexForKey } from '../a11y/chartKeys'
import type { ScenarioId } from '../contracts/simulationApi'
import { SCENARIO_STYLE } from './labData'
import { dateTicks, fmtNumber, linePath, linearScale, nearestIndex, niceTicks, spreadLabels, valueDomain } from './chartMath'

export interface LineSeries {
  scenario: ScenarioId
  values: Array<number | null>
}

interface Props {
  testId: string
  title: string
  unit: string
  description: string
  dates: readonly string[]
  series: readonly LineSeries[]
  selectedDate: string | null
  onSelectDate?: (iso: string) => void
  /** Force the value axis to start at zero (amounts, cumulative sums). */
  zero?: boolean
  referenceLines?: ReadonlyArray<{ value: number; label: string }>
  digits?: number
}

const W = 640
const H = 280
const M = { l: 50, r: 104, t: 14, b: 30 }
const PW = W - M.l - M.r
const PH = H - M.t - M.b

/**
 * One value axis, up to three scenarios. Colour follows the scenario and every line also has its own dash pattern. Direct labels sit at the end of each line, a legend is always
 * shown, and the selected day is marked. A missing value is a GAP in the line (never zero). Hovering shows the same-date values; clicking selects that day for the whole page.
 */
export function LineChart({ testId, title, unit, description, dates, series, selectedDate, onSelectDate, zero, referenceLines = [], digits = 1 }: Props) {
  const [hover, setHover] = useState<number | null>(null)
  const n = dates.length
  const geo = useMemo(() => {
    const dom = valueDomain([...series.map((s) => s.values), referenceLines.map((r) => r.value)], { zero })
    const { ticks, domain } = niceTicks(dom.min, dom.max, 5)
    const x = linearScale([0, Math.max(1, n - 1)], [0, PW])
    const y = linearScale(domain, [PH, 0])
    const paths = series.map((s) => linePath(s.values, (i) => x.map(i), (v) => y.map(v)))
    const ends = series.map((s) => {
      let last = -1
      s.values.forEach((v, i) => {
        if (v !== null) last = i
      })
      return last < 0 ? null : { index: last, value: s.values[last] as number }
    })
    const labelYs = spreadLabels(ends.map((e) => (e ? y.map(e.value) : PH)), 13, 8, PH)
    return { dom, ticks, x, y, paths, ends, labelYs, xt: dateTicks(dates, 6) }
  }, [series, dates, zero, referenceLines, n])

  const sel = selectedDate === null ? -1 : dates.indexOf(selectedDate)
  const shown = hover ?? (sel >= 0 ? sel : null)
  /** Date index under a pointer or click event, computed from the event's OWN position (a click can arrive before the hover state has re-rendered). */
  const indexAt = (e: { clientX: number; currentTarget: SVGRectElement }): number | null => {
    const r = e.currentTarget.getBoundingClientRect()
    return r.width ? nearestIndex(((e.clientX - r.left) / r.width) * PW, geo.x, n) : null
  }
  const move = (e: PointerEvent<SVGRectElement>) => {
    const i = indexAt(e)
    if (i !== null) setHover(i)
  }
  const fmt = (v: number | null) => (v === null ? 'no record' : `${fmtNumber(v, digits)} ${unit}`)
  const hintId = useId()
  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    if (!onSelectDate) return
    const k = nextIndexForKey(e.key, sel, n)
    if (k === null) return
    e.preventDefault()
    onSelectDate(dates[k])
  }

  return (
    <figure className="chart" data-testid={testId} tabIndex={onSelectDate ? 0 : undefined} onKeyDown={onKey} aria-describedby={onSelectDate ? hintId : undefined}>
      {onSelectDate && (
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
              {referenceLines.map((r) => (
                <g key={r.label}>
                  <line x1={0} x2={PW} y1={geo.y.map(r.value)} y2={geo.y.map(r.value)} className="refline" />
                  <text x={PW - 4} y={geo.y.map(r.value) - 4} textAnchor="end" className="tick">
                    {r.label}
                  </text>
                </g>
              ))}
              {series.map((s, k) => (
                <path key={s.scenario} d={geo.paths[k]} fill="none" stroke={SCENARIO_STYLE[s.scenario].cssVar} strokeWidth={2} strokeDasharray={SCENARIO_STYLE[s.scenario].dash || undefined} strokeLinecap="round" strokeLinejoin="round" data-testid={`${testId}-line-${s.scenario}`} />
              ))}
              {shown !== null && <line x1={geo.x.map(shown)} x2={geo.x.map(shown)} y1={0} y2={PH} className={hover !== null ? 'cursor' : 'marker'} data-testid={`${testId}-marker`} data-date={dates[shown]} />}
              {shown !== null &&
                series.map((s) => {
                  const v = s.values[shown]
                  return v === null || v === undefined ? null : <circle key={s.scenario} cx={geo.x.map(shown)} cy={geo.y.map(v)} r={4} fill={SCENARIO_STYLE[s.scenario].cssVar} className="dot" />
                })}
              {series.map((s, k) => {
                const e = geo.ends[k]
                if (!e) return null
                return (
                  <g key={s.scenario} transform={`translate(${geo.x.map(e.index) + 8},${geo.labelYs[k]})`}>
                    <line x1={0} x2={14} y1={0} y2={0} stroke={SCENARIO_STYLE[s.scenario].cssVar} strokeWidth={2} strokeDasharray={SCENARIO_STYLE[s.scenario].dash || undefined} />
                    <text x={18} y={4} className="endlabel">
                      {SCENARIO_STYLE[s.scenario].short}
                    </text>
                  </g>
                )
              })}
              <rect
                x={0}
                y={0}
                width={PW}
                height={PH}
                fill="transparent"
                onPointerMove={move}
                onPointerLeave={() => setHover(null)}
                onClick={(e) => {
                  const i = indexAt(e)
                  if (i !== null && onSelectDate) onSelectDate(dates[i])
                }}
                style={{ cursor: onSelectDate ? 'pointer' : 'default' }}
                data-testid={`${testId}-plot`}
              />
            </g>
          </svg>
          {hover !== null && (
            <div className="tooltip" role="tooltip" style={{ left: `${((M.l + geo.x.map(hover)) / W) * 100}%` }} data-testid={`${testId}-tooltip`}>
              <strong>{dates[hover]}</strong>
              {series.map((s) => (
                <div key={s.scenario}>
                  {SCENARIO_STYLE[s.scenario].short}: {fmt(s.values[hover])}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <ul className="legend" aria-label={`Legend: ${title}`}>
        {series.map((s) => (
          <li key={s.scenario}>
            <svg width="26" height="8" aria-hidden="true">
              <line x1="0" x2="26" y1="4" y2="4" stroke={SCENARIO_STYLE[s.scenario].cssVar} strokeWidth="2" strokeDasharray={SCENARIO_STYLE[s.scenario].dash || undefined} />
            </svg>
            {SCENARIO_STYLE[s.scenario].name}
          </li>
        ))}
      </ul>
      <p className="readout" data-testid={`${testId}-readout`} data-date={shown !== null ? dates[shown] : ''}>
        {shown === null ? 'Select a day to compare the scenarios on the same date.' : `${dates[shown]}: ${series.map((s) => `${SCENARIO_STYLE[s.scenario].short} ${fmt(s.values[shown])}`).join(' · ')}`}
      </p>
    </figure>
  )
}
