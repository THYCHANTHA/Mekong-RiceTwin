import type { ChallengeDefinition } from '../contracts/decisionApi'

interface Props {
  challenges: ChallengeDefinition[]
  active: string | null
  onLoad: (c: ChallengeDefinition) => void
}

/** The three challenges are CONFIGURATIONS sent by the server (no results): loading one fills the controls, which stay editable. */
export function DecisionChallenge({ challenges, active, onLoad }: Props) {
  return (
    <section className="panel" aria-label="Challenges" data-testid="challenges">
      <h3>
        Challenges <span className="experiment-label">EXPERIMENT - NOT AGRICULTURAL ADVICE</span>
      </h3>
      <div className="challenge-cards">
        {challenges.map((c) => (
          <button key={c.challenge_id} type="button" className="challenge-card" aria-pressed={active === c.challenge_id} data-testid={`challenge-${c.challenge_id}`} onClick={() => onLoad(c)}>
            <strong>{c.title}</strong>
            <span>{c.goal}</span>
            <span className="hint">
              {c.request.context.weather_scenario.toUpperCase()} weather · keep {c.request.yield_retention_target * 100} % · budget {c.request.season_water_budget_mm} mm · {c.label}
            </span>
          </button>
        ))}
      </div>
      <p className="hint">Challenge settings load into the controls below; change anything and run again. These are simulated experiments with a provisional model, not recommendations for a farm.</p>
    </section>
  )
}
