import type { Snapshot } from './project.js'
import type { District, LoadOptions } from './sdk/workshop.js'

export { project, snapshot } from './project.js'

export type Source = 'bundled' | 'latest' | 'pinned'
export interface DistrictOptions extends LoadOptions {
  source?: Source
}
export type Result =
  | (District & { source: 'latest' | 'pinned' })
  | (Omit<District, 'assets'> & { source: 'bundled'; assets: Snapshot['assets'] })

/** An unavailable or invalid release falls back to the copy shipped with the game. */
export function readDistrict(options?: DistrictOptions): Promise<Result>
