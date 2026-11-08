import type { ReactNode } from 'react'
import { SCIENTIFIC_NOTICE, SYNTHETIC_NOTICE } from '../provenance/notice'

interface Props {
  detail?: string
  badge?: ReactNode
}

/** Always visible while the displayed result is synthetic. Wording is fixed by the product requirement. */
export function SyntheticNotice({ detail, badge }: Props) {
  return (
    <div role="note" className="synthetic-notice" data-testid="synthetic-notice">
      <strong>{SYNTHETIC_NOTICE}</strong>
      {detail && <span className="synthetic-detail"> {detail}</span>}
      {badge && <span className="notice-badge">{badge}</span>}
    </div>
  )
}

/** Shown while the displayed result is real crop-model output: states that it is provisional, uncalibrated and local. */
export function ScientificNotice({ detail, badge }: Props) {
  return (
    <div role="note" className="scientific-notice" data-testid="scientific-notice">
      <strong>{SCIENTIFIC_NOTICE}</strong>
      {detail && <span className="synthetic-detail"> {detail}</span>}
      {badge && <span className="notice-badge">{badge}</span>}
    </div>
  )
}
