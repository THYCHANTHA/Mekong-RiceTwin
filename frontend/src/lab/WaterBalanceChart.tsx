import { GroupedBarChart } from './GroupedBarChart'
import { WATER_BALANCE_IDS, WATER_BALANCE_LABELS, metricGroups } from './labData'
import { ReportLine, type ReportProps } from './ReportLine'

/** Season totals of the water terms on one axis: rainfall in, and ET, runoff and deep percolation out. */
export function WaterBalanceChart({ report }: ReportProps) {
  return (
    <GroupedBarChart
      testId="chart-water-balance"
      title="Season water balance"
      description="rainfall, evapotranspiration, runoff and deep percolation totals for each scenario"
      groups={metricGroups(report, WATER_BALANCE_IDS, WATER_BALANCE_LABELS)}
      digits={0}
    />
  )
}

export function CumulativeWaterUse({ report }: ReportProps) {
  return <ReportLine report={report} channel="cumulative_evapotranspiration_mm" testId="chart-cumulative-et" title="Cumulative evapotranspiration (Tr + Es)" description="running total of transpiration plus soil evaporation by calendar date" zero digits={0} />
}

export function CumulativeRainfall({ report }: ReportProps) {
  return <ReportLine report={report} channel="cumulative_rainfall_mm" testId="chart-cumulative-rain" title="Cumulative rainfall given to the engine" description="running total of the (transformed) rainfall by calendar date" zero digits={0} />
}
