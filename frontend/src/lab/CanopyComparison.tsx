import { ReportLine, type ReportProps } from './ReportLine'

export function CanopyComparison({ report }: ReportProps) {
  return <ReportLine report={report} channel="canopy_cover_fraction" testId="chart-canopy" title="Daily canopy cover" description="green canopy cover fraction by calendar date for each scenario" zero digits={2} />
}
