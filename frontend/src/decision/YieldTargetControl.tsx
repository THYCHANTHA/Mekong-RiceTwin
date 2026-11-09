interface Props {
  value: number
  onChange: (fraction: number) => void
}

/** alpha: the share of the full-irrigation reference yield a strategy must keep. Range (0, 1]; the slider offers 50-100 %. */
export function YieldTargetControl({ value, onChange }: Props) {
  const pct = Math.round(value * 1000) / 10
  return (
    <section className="panel" aria-label="Yield retention target" data-testid="target-control">
      <h3>3. Yield to keep</h3>
      <div className="row">
        <input type="range" min={50} max={100} step={1} value={pct} aria-label="Yield retention target" data-testid="target-slider" onChange={(e) => onChange(Number(e.target.value) / 100)} />
        <label className="row">
          <input type="number" min={1} max={100} step={0.5} value={pct} aria-label="Yield retention target in percent" data-testid="target-input" onChange={(e) => onChange(Number(e.target.value) / 100)} />%
        </label>
      </div>
      <p className="hint">A strategy is feasible if its simulated yield is at least {pct} % of the full-irrigation reference yield under the same weather (computed by the server).</p>
    </section>
  )
}
