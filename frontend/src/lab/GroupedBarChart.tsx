import { useMemo } from 'react'
import { SCENARIO_STYLE, type BarGroup } from './labData'
import { fmtNumber, fmtPercent, linearScale, niceTicks, valueDomain } from './chartMath'

interface Props {
  testId: string
  title: string
  description: string
  groups: readonly BarGroup[]
  digits?: number
  /** Show the difference from NORMAL under each non-baseline bar (only where the report gives a valid percentage). */
  showDeltas?: boolean
}

const W = 640
const H = 300
const M = { l: 58, r: 12, t: 22, b: 52 }
const PW = W - M.l - M.r
const PH = H - M.t - M.b

/**
 * Grouped bars on ONE value axis (never dual axes): one group per measure, one bar per scenario, labelled with its value. A missing value is shown as "n/a" with no bar,
 * never as zero. Bars have rounded data-ends, a 2 px gap, and a zero baseline (negative values, such as a loss, extend below it).
 */
export function GroupedBarChart({ testId, title, description, groups, digits = 1, showDeltas = false }: Props) {
  const geo = useMemo(() => {
    const dom = valueDomain(groups.map((g) => g.bars.map((b) => b.value)), { zero: true })
    const { ticks, domain } = niceTicks(dom.min, dom.max, 5)
    const y = linearScale(domain, [PH, 0])
    return { dom, ticks, y, zeroY: y.map(0) }
  }, [groups])
  const unit = groups[0]?.unit ?? ''
  const gw = groups.length ? PW / groups.length : PW
  const bw = Math.min(46, (gw - 28) / 3)
  return (
    <figure className="chart" data-testid={testId}>
      <figcaption className="chart-title">
        {title} <span className="chart-unit">({unit})</span>
      </figcaption>
      {geo.dom.empty ? (
        <p className="chart-empty" data-testid={`${testId}-empty`}>
          No data available for this chart.
        </p>
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${description}`} className="chart-svg">
          <g transform={`translate(${M.l},${M.t})`}>
            {geo.ticks.map((t) => (
              <g key={t}>
                <line x1={0} x2={PW} y1={geo.y.map(t)} y2={geo.y.map(t)} className={t === 0 ? 'baseline' : 'grid'} />
                <text x={-8} y={geo.y.map(t) + 4} textAnchor="end" className="tick">
                  {fmtNumber(t, digits)}
                </text>
              </g>
            ))}
            {groups.map((g, gi) => {
              const gx = gi * gw + gw / 2 - (g.bars.length * (bw + 2)) / 2
              return (
                <g key={g.id} data-testid={`${testId}-group-${g.id}`}>
                  {g.bars.map((b, bi) => {
                    const x = gx + bi * (bw + 2)
                    const style = SCENARIO_STYLE[b.scenario]
                    if (b.value === null) {
                      return (
                        <text key={b.scenario} x={x + bw / 2} y={geo.zeroY - 6} textAnchor="middle" className="unavail" data-testid={`${testId}-${g.id}-${b.scenario}`} data-value="" aria-label={`${style.name}: unavailable. ${b.reason ?? ''}`}>
                          n/a
                        </text>
                      )
                    }
                    const top = Math.min(geo.y.map(b.value), geo.zeroY)
                    const h = Math.max(Math.abs(geo.y.map(b.value) - geo.zeroY), 1)
                    const negative = b.value < 0
                    const label = `${fmtNumber(b.value, digits)}`
                    return (
                      <g key={b.scenario}>
                        <rect x={x} y={top} width={bw} height={h} rx={4} fill={style.cssVar} data-testid={`${testId}-${g.id}-${b.scenario}`} data-value={b.value} role="img" aria-label={`${style.name}: ${label} ${g.unit}`} />
                        <text x={x + bw / 2} y={negative ? top + h + 13 : top - 5} textAnchor="middle" className="barlabel">
                          {label}
                        </text>
                        {showDeltas && b.scenario !== 'normal' && (
                          <text x={x + bw / 2} y={H - M.t - M.b + 16} textAnchor="middle" className="delta" data-testid={`${testId}-${g.id}-${b.scenario}-delta`}>
                            {b.deltaPercent === null ? 'n/a' : fmtPercent(b.deltaPercent)}
                          </text>
                        )}
                      </g>
                    )
                  })}
                  <text x={gi * gw + gw / 2} y={PH + (showDeltas ? 34 : 18)} textAnchor="middle" className="grouplabel">
                    {g.label}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      )}
      <ul className="legend" aria-label={`Legend: ${title}`}>
        {(groups[0]?.bars ?? []).map((b) => (
          <li key={b.scenario}>
            <span className="swatch" style={{ background: SCENARIO_STYLE[b.scenario].cssVar }} aria-hidden="true" />
            {SCENARIO_STYLE[b.scenario].name}
          </li>
        ))}
      </ul>
    </figure>
  )
}
