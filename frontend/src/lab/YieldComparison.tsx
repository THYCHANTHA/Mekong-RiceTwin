import { GroupedBarChart } from './GroupedBarChart'
import { metricGroups } from './labData'
import type { ReportProps } from './ReportLine'

/** Dry grain yield per scenario with the difference from NORMAL shown under each stress-test bar. */
export function YieldComparison({ report }: ReportProps) {
  return (
    <GroupedBarChart
      testId="chart-yield"
      title="Dry grain yield at harvest"
      description="simulated dry grain yield for each scenario (potential-level, uncalibrated)"
      groups={metricGroups(report, ['dry_yield_t_ha'], { dry_yield_t_ha: 'Dry grain yield' })}
      digits={2}
      showDeltas
    />
  )
}
