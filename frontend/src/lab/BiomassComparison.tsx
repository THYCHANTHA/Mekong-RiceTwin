import { ReportLine, type ReportProps } from './ReportLine'

export function BiomassComparison({ report }: ReportProps) {
  return <ReportLine report={report} channel="biomass_g_m2" testId="chart-biomass" title="Daily biomass" description="above-ground dry biomass by calendar date for each scenario" zero digits={0} />
}
