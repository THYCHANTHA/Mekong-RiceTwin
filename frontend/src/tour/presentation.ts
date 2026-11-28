import { TOUR_STEPS, type TourStep } from './tourSteps'
import type { ScriptId } from './tourAddress'

/**
 * Day 18: presenter mode. Two scripts (5 and 10 minutes) built from the guided tour's steps, so they point at the same real panels and use the same real
 * controls, with a section number, a suggested speaking time and speaker notes for a non-technical and a technical audience.
 *
 * Numbers in the notes are NOT invented: they are the results of the default settings (planting 2021-06-15, PaddyRice) as recorded through the real API in
 * src/test-data/comparison_report.json and decision_report.json (whose hashes the Day 17 fresh clone reproduced exactly). presentation.test.ts recomputes
 * each quoted number from those files. If the presenter changes the settings, the screen will show other values; the notes say "with the default settings".
 */
export const SECTIONS = [
  'Project introduction',
  'A Cambodian rice-farm digital twin',
  'Interactive 3D exploration',
  'Daily crop growth',
  'Paddy-water balance',
  'Weather and crop scenarios',
  'Scenario comparison',
  'Irrigation decision support',
  'Yield and economic estimates',
  'Scientific limitations and future development',
] as const

const base = (id: string): TourStep => {
  const s = TOUR_STEPS.find((x) => x.id === id)
  if (!s) throw new Error(`unknown tour step ${id}`)
  return s
}
const present = (id: string, section: number, seconds: number, notes: NonNullable<TourStep['notes']>, overrides: Partial<TourStep> = {}): TourStep => ({
  ...base(id), ...overrides, section, seconds, notes,
})

const FUTURE: TourStep = {
  id: 'future',
  view: 'decision',
  title: 'Future development',
  body: [
    'Calibration and validation with Cambodian field observations: the observation template, the calibration protocol and the validation split are ready, but no field data exist yet.',
    'A cross-check against FAO AquaCrop 7.3, which waits for FAO\'s written permission.',
    'Licence decisions for the project and its crop-model dependency, and a security review, before any public deployment.',
    'More sites and rice varieties only after calibration.',
  ],
  badges: ['provisional'],
}

// --- shared notes -----------------------------------------------------------------------------------------------------------------------------------------
const N = {
  welcome: {
    everyone: [
      'A digital twin is a computer copy of a real farm that we can run forward through a season, day by day, and change at will: plant later, take away rain, irrigate differently.',
      'This one is a small rice farm near Prey Veng in the Mekong delta. Everything you will see is computed live on this laptop.',
      'One sentence to remember: the crop model is not yet calibrated for Cambodia, so the results are what-if experiments, not forecasts.',
    ],
    technical: [
      'Backend: FastAPI with AquaCrop-OSPy 3.1.0 (FAO AquaCrop re-implemented in Python) behind an engine adapter; frontend: React, three.js; every result carries input and result SHA-256 hashes.',
      'Project gates G1-G3 and G5-G8 are passed; G4 (cross-check against FAO AquaCrop 7.3) waits for FAO\'s written permission; G9 (calibration foundation) is open on an intermittent software-renderer test stall.',
    ],
  },
  provenance: {
    everyone: ['Every page says where its numbers come from: the site, the weather data, the model and its version. Nothing is typed in by hand.'],
    technical: ['Weather: NASA POWER daily data for 2019-2023, frozen and hash-checked; reference evapotranspiration by FAO-56 Penman-Monteith, tested against the FAO-56 worked examples.'],
  },
  farmIntro: {
    everyone: ['The farm opens with an invented demonstration season, clearly labelled SYNTHETIC. Now we switch to the real crop model with one click.'],
    technical: ['The synthetic source needs no engine; the scientific source runs one full season (104 days with the default settings) in well under a second on this machine.'],
  },
  scene: {
    everyone: ['Rice height, density and colour follow the simulated crop; the water surface follows the simulated depth of standing water. The palms, houses and people are decoration.'],
    technical: ['Instanced rice geometry by derived growth stage; water and bunds are drawn three times taller than real scale for visibility, and the screen says so.'],
  },
  timeline: {
    everyone: ['Drag the timeline or press Play: we are now walking through the season. Everything on the page shows the same day.'],
  },
  crop: {
    everyone: ['Canopy cover is how much of the ground the leaves shade. Biomass is the weight of the plants. Grain only starts to build up after flowering.'],
    technical: ['Curves are engine outputs (canopy cover, biomass, harvest index); the growth-stage labels are derived from the engine\'s phenology milestones for display.'],
  },
  water: {
    everyone: [
      'A rice paddy is a pond with plants in it. Rain fills it; evaporation, the plants and drainage empty it.',
      'With the default 2021 season, 898 mm of rain fell and the crop used 417 mm through evaporation and transpiration.',
    ],
    technical: ['The daily balance closes: change in storage = rain + irrigation + capillary rise - runoff - deep percolation - evaporation - transpiration, independently checked to below 1e-9 mm per day in the tests.'],
  },
  scenarios: {
    everyone: ['Same farm, same everything, three kinds of weather: the real 2021 record, a drought (no rain from day 30 to day 75), and double rain. These are stress tests, not forecasts.'],
    technical: ['Weather transformations only; the engine configuration is identical. Planting date (2019-2023) and the crop representation (calendar days or growing degree days) can also be changed.'],
  },
  kpis: {
    everyone: [
      'With the default settings the model gives about 7.32 tonnes of grain per hectare in a normal season, 3.49 in the drought and 7.39 with double rain.',
      'So in this model the drought halves the harvest, while extra rain hardly changes it: the paddy simply drains the surplus.',
    ],
    technical: ['Yield responds to weather only through water stress here (water productivity is normalised by reference ET); flood damage is not simulated, which the lab states.'],
  },
  compare: {
    everyone: ['Keep a run, change one thing (here the planting date), run again: the comparison explains the difference in words.'],
  },
  decisionSetup: {
    everyone: ['The practical question: in a drought, how little irrigation water still keeps most of the harvest? Challenge A asks for 95 % of the fully irrigated yield within 500 mm of water.'],
    technical: ['The server evaluates a bounded grid of soil-moisture-threshold and fixed-schedule strategies, the rainfed season and a full-irrigation reference, all through the real engine.'],
  },
  decisionRun: {
    everyone: ['The server now runs every candidate strategy for the whole season. It takes a few seconds.'],
    technical: ['37 candidates with the Challenge A settings; selection = least irrigation among those meeting both the yield target and the budget; a Pareto frontier is reported.'],
  },
  summary: {
    everyone: [
      'With Challenge A, full irrigation gives 7.40 t/ha using 198 mm of water. The selected strategy keeps 7.28 t/ha with only 100 mm in 4 irrigations; without irrigation the drought season gives 3.49 t/ha.',
      'Roughly: half the water for about 98 % of the harvest. The money figures use placeholder prices, so read them as illustrations.',
    ],
    technical: ['Selected: threshold irrigation at 30 % of total available water, at most 25 mm per event; 26 of the 37 candidates met both constraints.'],
  },
  limits: {
    everyone: ['The honest part: the model has not been checked against Cambodian field measurements, the weather is one satellite-based grid cell, and prices are illustrative. Use it to explore and to learn, not to decide a real farm\'s irrigation.'],
    technical: ['Also: threshold irrigation is triggered by root-zone depletion, so it cannot maintain a ponding depth; irrigation is one field-average depth per day; the candidate grid is finite.'],
  },
  future: {
    everyone: ['Next steps: measure real fields and calibrate, cross-check against FAO\'s own AquaCrop, settle the licences, and only then open it to more users.'],
  },
}

const CHALLENGE_A_AND_RUN = { label: 'Load Challenge A and run it', steps: [{ kind: 'click' as const, target: 'challenge-A' }, { kind: 'click' as const, target: 'decision-run' }] }

export const DEMO10: TourStep[] = [
  present('welcome', 1, 45, N.welcome),
  present('ov-provenance', 2, 35, N.provenance),
  present('farm-intro', 3, 30, N.farmIntro),
  present('farm-scene', 3, 45, N.scene),
  present('farm-timeline', 4, 25, N.timeline),
  present('farm-crop', 4, 45, N.crop),
  present('farm-water', 5, 55, N.water),
  present('lab-setup', 6, 35, N.scenarios),
  present('lab-run', 6, 20, { everyone: ['Three full seasons are computed on the server, one per scenario.'] }),
  present('lab-kpis', 7, 50, N.kpis),
  present('lab-compare', 7, 35, N.compare),
  present('decision-setup', 8, 35, N.decisionSetup, { action: { label: 'Load Challenge A', steps: [{ kind: 'click', target: 'challenge-A' }] } }),
  present('decision-run', 8, 25, N.decisionRun),
  present('decision-summary', 9, 60, N.summary),
  present('decision-limits', 10, 40, N.limits),
  { ...FUTURE, section: 10, seconds: 20, notes: N.future },
]

// Day 19: timings rebalanced by the speaking-time check (130 words per minute): the introduction and the 3D step needed more time than planned.
export const DEMO5: TourStep[] = [
  present('welcome', 1, 42, N.welcome),
  present('ov-provenance', 2, 15, N.provenance),
  present('farm-intro', 3, 16, N.farmIntro),
  present('farm-scene', 3, 35, { everyone: [...N.scene.everyone, ...N.timeline.everyone, ...N.crop.everyone] }),
  present('farm-water', 5, 30, N.water),
  present('lab-run', 6, 20, N.scenarios),
  present('lab-kpis', 7, 30, N.kpis),
  present('decision-run', 8, 30, { everyone: [...N.decisionSetup.everyone, ...N.decisionRun.everyone] }, { action: CHALLENGE_A_AND_RUN }),
  present('decision-summary', 9, 38, N.summary),
  present('decision-limits', 10, 35, { everyone: [...N.limits.everyone, ...N.future.everyone] }),
]

export const SCRIPTS: Record<ScriptId, { title: string; minutes: number | null; steps: TourStep[] }> = {
  tour: { title: 'Guided tour', minutes: null, steps: TOUR_STEPS },
  demo5: { title: '5-minute demonstration', minutes: 5, steps: DEMO5 },
  demo10: { title: '10-minute presentation', minutes: 10, steps: DEMO10 },
}
