import type { ComparisonReport } from '../contracts/comparisonApi'
import { LineChart, type LineSeries } from './LineChart'
import { channelOf } from './labData'
import { useLabSelection } from './useLabSelection'

export interface ReportProps {
  report: ComparisonReport
}

/** Chart series are the aligned channels of the report, one per scenario, passed through unchanged. */
export function seriesOf(report: ComparisonReport, channelId: string): LineSeries[] {
  return channelOf(report, channelId).by_scenario.map((v) => ({ scenario: v.scenario_id, values: v.values }))
}

interface Extra {
  channel: string
  testId: string
  title: string
  description: string
  zero?: boolean
  digits?: number
  referenceLines?: ReadonlyArray<{ value: number; label: string }>
}

/** A line chart of one aligned channel, wired to the lab's ONE selected day (shared with the 3D scene). */
export function ReportLine({ report, channel, testId, title, description, zero, digits, referenceLines }: ReportProps & Extra) {
  const { date, select } = useLabSelection()
  return (
    <LineChart
      testId={testId}
      title={title}
      unit={channelOf(report, channel).unit}
      description={description}
      dates={report.series.dates}
      series={seriesOf(report, channel)}
      selectedDate={date}
      onSelectDate={select}
      zero={zero}
      digits={digits}
      referenceLines={referenceLines}
    />
  )
}
