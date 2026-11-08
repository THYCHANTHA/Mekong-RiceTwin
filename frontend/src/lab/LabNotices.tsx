import type { ComparisonReport } from '../contracts/comparisonApi'

/** The statements that must stay visible: stress-test status, PROVISIONAL model, no flood-damage claim, illustrative economics. Texts come from the server's report. */
export function LabNotices({ report }: { report: ComparisonReport }) {
  const m = report.manifest
  return (
    <div className="lab-notices" data-testid="lab-notices">
      <p className="notice notice-stress" data-testid="notice-stress" role="note">
        <strong>CONTROLLED STRESS-TEST SCENARIOS.</strong> {report.statements[0]}
      </p>
      <p className="notice notice-model" data-testid="notice-model" role="note">
        <strong>
          MODEL STATUS: PROVISIONAL &mdash; {m.engine_name} {m.engine_version}, not calibrated or validated for Cambodia.
        </strong>{' '}
        Not the official FAO 7.3 software; the FAO cross-check is blocked pending written permission. Yields are potential-level, not forecasts.
      </p>
      <p className="notice notice-flood" data-testid="notice-flood" role="note">
        {report.statements[1]}
      </p>
    </div>
  )
}
