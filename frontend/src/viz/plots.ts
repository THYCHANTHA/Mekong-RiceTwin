/**
 * Plot layout (SCENE units, metres). The backend simulates ONE field-average result; the six plots are VISUALIZATION SUBDIVISIONS of it:
 * no plot has its own model output. Coordinates: X east, Z south, Y up; origin at the centre of the field.
 */
export const PLOT_COLUMNS = 3
export const PLOT_ROWS = 2
export const PLOT_WIDTH_X = 12
export const PLOT_DEPTH_Z = 8
export const BUND_WIDTH = 0.6
export const CANAL_WIDTH = 1.6
export const HILL_SPACING = 0.6

export interface PlotLayout {
  id: string
  index: number
  column: number
  row: number
  centreX: number
  centreZ: number
  widthX: number
  depthZ: number
}

export const FIELD_WIDTH_X = PLOT_COLUMNS * PLOT_WIDTH_X + (PLOT_COLUMNS + 1) * BUND_WIDTH
export const FIELD_DEPTH_Z = PLOT_ROWS * PLOT_DEPTH_Z + (PLOT_ROWS + 1) * BUND_WIDTH

export function plotLayouts(): PlotLayout[] {
  const out: PlotLayout[] = []
  for (let row = 0; row < PLOT_ROWS; row++) {
    for (let column = 0; column < PLOT_COLUMNS; column++) {
      const index = row * PLOT_COLUMNS + column
      out.push({
        id: `P${index + 1}`,
        index,
        column,
        row,
        centreX: -FIELD_WIDTH_X / 2 + BUND_WIDTH + PLOT_WIDTH_X / 2 + column * (PLOT_WIDTH_X + BUND_WIDTH),
        centreZ: -FIELD_DEPTH_Z / 2 + BUND_WIDTH + PLOT_DEPTH_Z / 2 + row * (PLOT_DEPTH_Z + BUND_WIDTH),
        widthX: PLOT_WIDTH_X,
        depthZ: PLOT_DEPTH_Z,
      })
    }
  }
  return out
}

export const PLOT_LAYOUTS: readonly PlotLayout[] = plotLayouts()
export const PLOT_IDS: readonly string[] = PLOT_LAYOUTS.map((p) => p.id)

/**
 * DECORATIVE foreground fringe: a strip of the SAME crop at the SAME visual stage and water depth, planted along the south bank so the
 * default camera has crop detail close up. It is not a seventh simulated plot (not selectable, no inspector entry).
 */
export const FRINGE_LAYOUT: PlotLayout = { id: 'F1', index: 6, column: 0, row: 2, centreX: 5, centreZ: 15.2, widthX: 38, depthZ: 6 }
