/** Wording that must appear exactly as written, kept in a tiny module so nothing heavy (and no data file) is imported with it. */
export const SYNTHETIC_NOTICE = 'SYNTHETIC DEMONSTRATION DATA — NOT MEASURED FARM OBSERVATIONS.'

export const SCIENTIFIC_NOTICE = 'LOCAL SCIENTIFIC SIMULATION — AquaCrop-OSPy, PROVISIONAL: NOT CALIBRATED OR VALIDATED FOR CAMBODIA.'

/** A result is synthetic when it says so itself (warning code): the banner never depends on a file name or on the requested source alone. */
export function isSyntheticResult(r: { warnings: Array<{ code: string }> }): boolean {
  return r.warnings.some((w) => w.code === 'SYNTHETIC_FIXTURE')
}
