import type { Group } from 'three'
import type { Factories } from './sdk/three.js'
import type { DistrictOptions, Result } from './district.js'

export { linkZone } from './sdk/three.js'

export interface DistrictGroup extends Group {
  userData: Pick<Result, 'revision' | 'source' | 'placements' | 'route'>
}
/** Models face -Z and have their pivot at the center of the footprint on the floor. */
export function createDistrict(options?: DistrictOptions & { factories?: Factories }): Promise<DistrictGroup>
