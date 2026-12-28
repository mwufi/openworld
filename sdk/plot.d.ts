export type Cell = [x: number, z: number]
export interface Piece {
  id: string
  width: number
  depth: number
  cost: number
}

/** Keep these rules with your game. The checker also accepts imported JSON. */
export interface PlotKit {
  format: string
  plot: string
  kit: string
  revision: number
  columns: number
  rows: number
  meters: number
  entry: readonly number[]
  exit: readonly number[]
  reserved: readonly (readonly number[])[]
  budget: number
  pieces: readonly Piece[]
  textures?: readonly string[]
}

/** Grid coordinates in the layout. Clockwise quarter turns are 0 through 3. */
export interface GridItem {
  piece: string
  x: number
  z: number
  turn: number
}
export interface Layout {
  format: string
  plot: string
  kit: string
  base: number
  items: readonly GridItem[]
}
/** Floor pivot in local meters after validation. */
export interface Placement extends GridItem {
  turn: 0 | 1 | 2 | 3
}
export interface ValidPlot {
  ok: true
  placements: Placement[]
  route: Cell[]
  cost: number
}
export interface PlotError {
  code: string
  path: string
  message: string
}

export function checkPlot(kit: unknown, draft: unknown): ValidPlot | { ok: false; error: PlotError }
export interface UnrealRow {
  Name: string
  Piece: string
  X: number
  Y: number
  Z: number
  Yaw: number
}
export function unrealRows(placements: readonly Placement[]): UnrealRow[]
