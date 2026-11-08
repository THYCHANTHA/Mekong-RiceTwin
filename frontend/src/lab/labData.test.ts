import { describe, expect, it } from 'vitest'
import { WATER_BALANCE_IDS, axisIndex, channelOf, deltaOf, economicsGroups, metricGroups, metricOf, outcomeOf, readoutAtDate, yieldDeltaText, SCENARIO_STYLE } from './labData'
import { comparisonReport as r } from '../test-utils/fakes'

describe('lab data selectors read the report, they do not compute science', () => {
  it('finds outcomes, metrics and deltas by id', () => {
    expect(outcomeOf(r, 'drought')?.manifest.name).toBe('DROUGHT')
    const y = metricOf(outcomeOf(r, 'normal')!, 'dry_yield_t_ha')!
    expect(y.value).toBe(r.outcomes[0].result.summary.dry_yield_t_ha)
    expect(deltaOf(outcomeOf(r, 'drought')!, 'dry_yield_t_ha')?.percent).toBeLessThan(-50)
    expect(outcomeOf(r, 'excess_water')).toBeDefined()
  })

  it('water-balance groups equal the metrics of each scenario, in the order of the outcomes', () => {
    const groups = metricGroups(r, WATER_BALANCE_IDS)
    expect(groups.map((g) => g.id)).toEqual([...WATER_BALANCE_IDS])
    for (const g of groups) {
      expect(g.bars.map((b) => b.scenario)).toEqual(['normal', 'drought', 'excess_water'])
      g.bars.forEach((b, i) => expect(b.value).toBe(metricOf(r.outcomes[i], g.id)!.value))
      expect(g.unit).toBe('mm')
    }
  })

  it('an unavailable metric becomes a null bar WITH its reason (nothing substituted)', () => {
    const [g] = metricGroups(r, ['irrigation_water_productivity_kg_m3'])
    expect(g.bars.every((b) => b.value === null && /no irrigation/.test(b.reason ?? ''))).toBe(true)
  })

  it('economics groups come from each scenario\'s economics result', () => {
    const [rev, cost, profit] = economicsGroups(r)
    r.outcomes.forEach((o, i) => {
      expect(rev.bars[i].value).toBe(o.economics.gross_revenue_usd)
      expect(cost.bars[i].value).toBe(o.economics.total_cost_usd)
      expect(profit.bars[i].value).toBe(o.economics.profit_usd)
    })
  })

  it('same-date readouts come from the aligned series by DATE', () => {
    const date = r.series.dates[60]
    const ponded = readoutAtDate(r, 'ponded_water_mm', date)
    r.outcomes.forEach((o, i) => {
      expect(ponded[i].scenario).toBe(o.manifest.scenario_id)
      expect(ponded[i].value).toBe(o.result.daily.water.ponded_water_mm[o.result.daily.dates.indexOf(date)])
    })
    expect(readoutAtDate(r, 'ponded_water_mm', '1999-01-01').every((x) => x.value === null)).toBe(true)
    expect(axisIndex(r, date)).toBe(60)
    expect(() => channelOf(r, 'nope')).toThrow()
  })

  it('yield delta text is signed percent, or the reason', () => {
    expect(yieldDeltaText(outcomeOf(r, 'drought')!)).toMatch(/^-5\d\.\d %$/)
    expect(yieldDeltaText(outcomeOf(r, 'excess_water')!)).toMatch(/^\+0\.\d %$/)
  })

  it('every scenario has a distinct colour variable and a distinct dash (identity never rests on colour alone)', () => {
    const s = Object.values(SCENARIO_STYLE)
    expect(new Set(s.map((x) => x.cssVar)).size).toBe(3)
    expect(new Set(s.map((x) => x.dash)).size).toBe(3)
  })
})
