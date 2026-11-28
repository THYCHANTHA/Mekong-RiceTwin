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
      {/* Day 11 robustness finding (docs/robustness/ROBUSTNESS_METHOD.md, verified on the engine with constant CO2): stated so that nobody reads a yield
          difference between scenarios as a general weather response of rice. */}
      <p className="notice notice-weather" data-testid="notice-weather" role="note">
        <strong>How weather affects yield in this model:</strong> only through water stress. For the calendar-day PaddyRice crop used here, a season that keeps
        standing water gives the same simulated yield whatever its sunshine or evaporation demand, and the 2019-2023 temperatures at this site made no difference
        either (the model normalises crop water productivity by reference evapotranspiration). The yield differences here therefore come from water shortage, as
        in DROUGHT. Real rice also responds to radiation, heat, nutrients and pests in ways this model does not represent.
      </p>
    </div>
  )
}
