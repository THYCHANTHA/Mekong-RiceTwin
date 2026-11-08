import { ReportLine, type ReportProps } from './ReportLine'

/** Same-date ponded-water depth for every scenario, with the bund height as a reference line. */
export function PondingComparison({ report }: ReportProps) {
  const bund = report.manifest.entries[0]?.field.bund_height_mm
  return (
    <ReportLine
      report={report}
      channel="ponded_water_mm"
      testId="chart-ponding"
      title="Daily ponded-water depth"
      description="end-of-day ponded depth on each calendar date for each scenario"
      zero
      referenceLines={bund ? [{ value: bund, label: `bund ${bund} mm` }] : []}
    />
  )
}
