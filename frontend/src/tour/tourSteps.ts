/**
 * Day 17: the guided product tour. Every step points at a REAL control or panel of the application (by its data-testid) and explains it in plain language.
 * The tour never shows numbers of its own: the values the visitor reads are the ones the application received from the server. An action only operates the
 * real controls (chooses an option, types a date, presses a button), exactly as the visitor could.
 */
export type TourView = 'overview' | 'farm' | 'lab' | 'decision'

/** What kind of information a step is about. Shown as a tag in the tour card so nothing provisional or invented reads as measured. */
export type TourBadge = 'synthetic' | 'provisional' | 'illustrative' | 'real-weather' | 'decorative'

export const BADGE_TEXT: Record<TourBadge, string> = {
  synthetic: 'SYNTHETIC: invented demonstration data, no crop model',
  provisional: 'PROVISIONAL: crop model not calibrated for Cambodia',
  illustrative: 'ILLUSTRATIVE: assumed prices and costs, not market data',
  'real-weather': 'REAL WEATHER: NASA POWER daily estimates, not farm measurements',
  decorative: 'DECORATIVE: scenery that is not simulated',
}

export type TourActionStep =
  | { kind: 'click'; target: string }
  | { kind: 'select'; target: string; value: string }
  | { kind: 'input'; target: string; value: string }

export interface TourAction {
  /** Button text, e.g. "Run it for me". */
  label: string
  steps: TourActionStep[]
}

export interface TourStep {
  id: string
  view: TourView
  /** data-testid of the element to highlight; absent for a step about the whole page. */
  target?: string
  title: string
  body: string[]
  badges?: TourBadge[]
  /** Optional: operate the real controls for the visitor. */
  action?: TourAction
  /** Shown when the target is not on the page yet (for example, results that appear after a run). */
  waitHint?: string
}

export const TOUR_STEPS: TourStep[] = [
  // --- 1. Overview -------------------------------------------------------------------------------------------------------------------------------------
  {
    id: 'welcome',
    view: 'overview',
    title: 'Welcome to Mekong RiceTwin',
    body: [
      'Mekong RiceTwin is a digital twin of a small rice farm near Prey Veng, Cambodia, in the Mekong delta. It simulates one growing season day by day: how the crop grows, how much water is in the paddy, and what that could mean for yield and income.',
      'The crop model (AquaCrop-OSPy) runs on this computer with real daily weather for 2019-2023. It has NOT been calibrated with Cambodian field measurements, so treat every result as a what-if experiment, not a forecast.',
      'This tour visits four real pages: the Overview, the 3D farm, the Scenario Lab and the Decision Lab. Use Next and Previous, or press Escape to leave the tour at any time.',
    ],
    badges: ['provisional'],
  },
  {
    id: 'ov-settings',
    view: 'overview',
    target: 'ov-bar',
    title: 'Choose the season',
    body: [
      'The planting date is the day the seedlings are transplanted into the flooded field. The crop setting chooses how the model counts the season: by calendar days or by accumulated heat (growing degree days).',
      'Weather "Normal" uses the recorded weather of the planting year unchanged. "Drought" and "Excess water" are controlled stress tests of that record, not forecasts. Press "Show this season" to run the model again.',
    ],
    badges: ['real-weather'],
    waitHint: 'The settings bar appears when the page has loaded.',
  },
  {
    id: 'ov-crop',
    view: 'overview',
    target: 'ov-crop',
    title: 'Crop development',
    body: [
      '"Day N after planting" is the crop age on the selected day of the timeline above. The growth stage (seedling, tillering, flowering, ripening) is derived from the simulated canopy for display; the model itself does not report stages.',
      'Drag the timeline or press Play to move through the season: every card on this page follows the selected day.',
    ],
    badges: ['provisional'],
    waitHint: 'This card appears once the season has been simulated (a few seconds).',
  },
  {
    id: 'ov-water',
    view: 'overview',
    target: 'ov-water',
    title: 'Water: where the rain goes',
    body: [
      'Rice paddies need a lot of water. Rainfall and irrigation come in; evapotranspiration (water evaporated from the soil and water surface plus water the plants release through their leaves) and losses (runoff and deep percolation below the roots) go out.',
      'The Overview shows a rainfed season, so irrigation is zero here. The Decision Lab adds irrigation strategies.',
    ],
    badges: ['real-weather', 'provisional'],
    waitHint: 'This card appears once the season has been simulated.',
  },
  {
    id: 'ov-production',
    view: 'overview',
    target: 'ov-production',
    title: 'Production: simulated yield',
    body: [
      'Yield is the dry grain the model expects per hectare (t/ha) at harvest; biomass is all the dry plant matter above ground. These are model outputs, never measurements.',
      'Without calibration the model behaves close to its potential: its yields are about twice the official Cambodian provincial averages. Compare scenarios with each other, not with a real harvest.',
    ],
    badges: ['provisional'],
    waitHint: 'This card appears once the season has been simulated.',
  },
  {
    id: 'ov-economics',
    view: 'overview',
    target: 'ov-economics',
    title: 'Illustrative economics',
    body: [
      'Revenue is yield times an assumed paddy price; costs are assumed per-hectare costs; profit is the difference. The prices and costs are round illustrative numbers that you can change in the Scenario Lab and the Decision Lab. They are not market data.',
    ],
    badges: ['illustrative'],
    waitHint: 'This card appears once the season has been simulated.',
  },
  {
    id: 'ov-provenance',
    view: 'overview',
    target: 'ov-provenance',
    title: 'Where every number comes from',
    body: [
      'This line names the scenario, the planting date, the crop setting, the weather dataset and the engine version that produced the page. Every page of RiceTwin carries a line like this, so a result can always be traced and reproduced.',
    ],
    badges: ['provisional'],
    waitHint: 'This line appears once the season has been simulated.',
  },
  // --- 2. 3D farm --------------------------------------------------------------------------------------------------------------------------------------
  {
    id: 'farm-intro',
    view: 'farm',
    target: 'source-bar',
    title: 'The 3D farm starts with a demonstration',
    body: [
      'The farm page opens with the SYNTHETIC demonstration season: invented data that needs no crop model, so there is always something to explore. The page says so in a yellow notice.',
      'To see the real crop model instead, choose "Local scientific simulation" as the data source and press Run. The tour can do this for you.',
    ],
    badges: ['synthetic'],
    action: {
      label: 'Run the crop model for me',
      steps: [
        { kind: 'select', target: 'source-select', value: 'local_scientific' },
        { kind: 'click', target: 'btn-run' },
      ],
    },
  },
  {
    id: 'farm-scene',
    view: 'farm',
    target: 'farm-scene-host',
    title: 'The farm in 3D',
    body: [
      'Six rice plots on a Mekong delta farm. The rice height, density and colour follow the simulated canopy and biomass of the selected day; the water surface follows the simulated depth of standing water; dry soil cracks when the soil water runs low.',
      'Drag to rotate, scroll to zoom, or click a plot (or the P1-P6 buttons) to inspect it. The sky, people, palms and houses are decoration only.',
    ],
    badges: ['provisional', 'decorative'],
    waitHint: 'The 3D view appears when the simulation has loaded.',
  },
  {
    id: 'farm-timeline',
    view: 'farm',
    target: 'timeline',
    title: 'Move through the season',
    body: [
      'The timeline selects one day of the season. Drag it, use the arrow keys, or press Play to watch the crop grow. Small marks on the timeline show irrigation days.',
      'The 3D farm, the panels and the charts all show the same selected day.',
    ],
    waitHint: 'The timeline appears when the simulation has loaded.',
  },
  {
    id: 'farm-crop',
    view: 'farm',
    target: 'crop-panel',
    title: 'Daily crop development',
    body: [
      'Canopy cover is the share of the ground shaded by leaves (0-100 %). Biomass is the dry weight of the plants (t/ha). Yield builds up only after flowering, as the grain fills.',
      'Click a chart, or focus it with Tab and use the arrow keys, to jump to that day.',
    ],
    badges: ['provisional'],
    waitHint: 'This panel appears when the simulation has loaded.',
  },
  {
    id: 'farm-water',
    view: 'farm',
    target: 'water-panel',
    title: 'Paddy water',
    body: [
      'Ponded water is the layer of standing water on the field (mm). Soil water is the water held in the root zone. When both run low, the plants close their pores and transpire less than they could: the panel reports this as water stress.',
      'The daily water balance shows what came in (rain, irrigation) and what went out (evaporation, plant transpiration, runoff, percolation), and checks that the change in stored water matches.',
    ],
    badges: ['provisional'],
    waitHint: 'This panel appears when the simulation has loaded.',
  },
  // --- 3. Scenario Lab ---------------------------------------------------------------------------------------------------------------------------------
  {
    id: 'lab-setup',
    view: 'lab',
    target: 'lab-setup',
    title: 'Scenario Lab: set up an experiment',
    body: [
      'The Scenario Lab runs the same farm under different weather and compares the results. Choose the planting date (2019-2023) and the crop setting, and tick the weather scenarios to compare. NORMAL is always included as the reference.',
      'DROUGHT removes all rain from growing-season day 30 to day 75; EXCESS WATER doubles every day\'s rain. Everything else stays identical, so differences come from the weather alone. Scenario Lab runs are rainfed.',
    ],
    badges: ['real-weather', 'provisional'],
  },
  {
    id: 'lab-run',
    view: 'lab',
    target: 'lab-bar',
    title: 'Run the scenarios',
    body: [
      'Press "Run the scenarios". The server runs one full season per scenario with the crop model (a few seconds), and shows nothing until every run has finished.',
    ],
    badges: ['provisional'],
    action: { label: 'Run the scenarios for me', steps: [{ kind: 'click', target: 'lab-run' }] },
  },
  {
    id: 'lab-kpis',
    view: 'lab',
    target: 'kpis',
    title: 'Key indicators',
    body: [
      'Each tile is one indicator of the active scenario: yield, biomass, water use, water productivity (kg of grain per cubic metre of water used) and more. The small difference under a value compares it with NORMAL.',
      'The scenario buttons above the tiles switch the active scenario; the 3D farm and the daily twin below switch with it.',
    ],
    badges: ['provisional'],
    waitHint: 'Run the scenarios first: the indicators appear when the runs have finished.',
  },
  {
    id: 'lab-compare',
    view: 'lab',
    target: 'lab-keep',
    title: 'Compare two planting dates',
    body: [
      '"Keep this run" stores the current results. Change a setting, run again, keep that run too, and the run comparison below explains what changed between them.',
      'The tour can do this for you: keep this run, move the planting date to 2021-07-15, run again and keep the second run.',
    ],
    badges: ['provisional'],
    waitHint: 'Run the scenarios first.',
    action: {
      label: 'Compare with a later planting date',
      steps: [
        { kind: 'click', target: 'lab-keep' },
        { kind: 'input', target: 'setup-planting', value: '2021-07-15' },
        { kind: 'click', target: 'lab-run' },
        { kind: 'click', target: 'lab-keep' },
      ],
    },
  },
  {
    id: 'lab-runs',
    view: 'lab',
    target: 'run-comparison',
    title: 'Run comparison',
    body: [
      'The kept runs side by side, with the differences written out in words. When two runs are planted in different years, a note explains that part of the difference comes from that year\'s atmospheric CO2 concentration, which the model uses, and not only from the weather.',
    ],
    badges: ['provisional'],
    waitHint: 'Keep at least one run to see the comparison.',
  },
  // --- 4. Decision Lab ---------------------------------------------------------------------------------------------------------------------------------
  {
    id: 'decision-setup',
    view: 'decision',
    target: 'strategy-selector',
    title: 'Decision Lab: irrigation strategies',
    body: [
      'The Decision Lab asks a practical question: how little irrigation water can keep most of the yield? Choose a strategy: rainfed, a fixed schedule of your own, a soil-moisture threshold (irrigate when the root zone dries to a set level), or "Optimized", where the server searches a grid of thresholds for you.',
      'Then set the season\'s water budget (mm of irrigation; 1 mm on one hectare is 10 cubic metres) and the share of the fully irrigated yield you want to keep.',
    ],
    badges: ['provisional'],
    waitHint: 'The controls appear when the lab has loaded what the crop engine supports.',
  },
  {
    id: 'decision-run',
    view: 'decision',
    target: 'decision-bar',
    title: 'Evaluate the candidates',
    body: [
      'The server runs a fully irrigated reference, the rainfed season and every candidate strategy through the crop model, then keeps the candidate that uses the least water while meeting both your budget and your yield target. If none does, it says so.',
    ],
    badges: ['provisional'],
    action: { label: 'Run the evaluation for me', steps: [{ kind: 'click', target: 'decision-run' }] },
  },
  {
    id: 'decision-summary',
    view: 'decision',
    target: 'decision-summary',
    title: 'The recommendation and its trade-off',
    body: [
      'The summary states which strategy was chosen, how much water it uses compared with full irrigation and with rainfed farming, and how much yield it keeps. The irrigation calendar lists the days it would irrigate.',
      'Below, the 3D farm and the daily twin show the chosen strategy; you can switch to any other candidate to see why it lost.',
    ],
    badges: ['provisional', 'illustrative'],
    waitHint: 'Run the evaluation first: the summary appears when it has finished (up to about a minute).',
  },
  {
    id: 'decision-limits',
    view: 'decision',
    target: 'decision-limitations',
    title: 'What this does not tell you',
    body: [
      'Read this list before drawing any conclusion. Among other things: the crop model is not calibrated for Cambodia; no measured irrigation, yield or water-use observations exist for the site, so nothing is validated; irrigation is one field-average depth per day with no canal hydraulics; the search is a finite grid; prices are illustrative.',
      'RiceTwin is a learning and exploration tool. Thank you for taking the tour.',
    ],
    badges: ['provisional', 'illustrative'],
    waitHint: 'The limitations are listed with the results of an evaluation.',
  },
]

export const TOUR_PARAM = 'tour'

/** The view of a page from its query string (`null` for the toolchain shell, which has no tour). */
export function viewOf(search: string): TourView | null {
  const v = new URLSearchParams(search).get('view')
  if (v === 'toolchain') return null
  return v === 'overview' || v === 'lab' || v === 'decision' ? v : 'farm'
}

/** The tour step requested by the URL, or null when no tour is running (or the value is not a valid step). */
export function stepFromSearch(search: string, count = TOUR_STEPS.length): number | null {
  const raw = new URLSearchParams(search).get(TOUR_PARAM)
  if (raw === null || !/^\d+$/.test(raw)) return null
  const i = Number(raw)
  return i < count ? i : null
}

/** The address of a tour step: its view plus `tour=<index>`. */
export function tourUrl(index: number, steps: TourStep[] = TOUR_STEPS): string {
  const view = steps[index].view
  return view === 'farm' ? `/?${TOUR_PARAM}=${index}` : `/?view=${view}&${TOUR_PARAM}=${index}`
}

/** The current address without the tour parameter (used when the tour ends). */
export function withoutTour(search: string): string {
  const p = new URLSearchParams(search)
  p.delete(TOUR_PARAM)
  const s = p.toString()
  return s ? `?${s}` : ''
}

export const TOUR_START_URL = tourUrl(0)

export const VIEW_NAME: Record<TourView, string> = { overview: 'Overview', farm: '3D farm', lab: 'Scenario Lab', decision: 'Decision Lab' }
