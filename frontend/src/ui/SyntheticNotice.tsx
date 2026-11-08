import { SYNTHETIC_NOTICE } from '../fixtures/loadDemoSeason'

/** Always visible while the displayed result is synthetic. Wording is fixed by the product requirement. */
export function SyntheticNotice({ detail }: { detail?: string }) {
  return (
    <div role="note" className="synthetic-notice" data-testid="synthetic-notice">
      <strong>{SYNTHETIC_NOTICE}</strong>
      {detail && <span className="synthetic-detail"> {detail}</span>}
    </div>
  )
}
