interface Props {
  value: number
  onChange: (mm: number) => void
  max: number
}

/** Seasonal irrigation water available (gross mm). 1 mm over one hectare is 10 m3: a unit conversion of the INPUT, shown for orientation. */
export function WaterBudgetControl({ value, onChange, max }: Props) {
  const sliderMax = Math.min(max, 1000)
  return (
    <section className="panel" aria-label="Water availability" data-testid="budget-control">
      <h3>2. Water available this season</h3>
      <div className="row">
        <input type="range" min={0} max={sliderMax} step={10} value={Math.min(value, sliderMax)} aria-label="Seasonal irrigation budget" data-testid="budget-slider" onChange={(e) => onChange(Number(e.target.value))} />
        <label className="row">
          <input type="number" min={0} max={max} step={1} value={value} aria-label="Seasonal irrigation budget in mm" data-testid="budget-input" onChange={(e) => onChange(Number(e.target.value))} />
          mm
        </label>
      </div>
      <p className="hint" data-testid="budget-readout">
        {value} mm gross per season = {(value * 10).toLocaleString('en-US')} m3 per hectare. Generated candidates stop irrigating when it is used (engine cap); every candidate is checked against it.
        {value === 0 && ' With 0 mm only the rainfed candidate can be executed.'}
      </p>
    </section>
  )
}
