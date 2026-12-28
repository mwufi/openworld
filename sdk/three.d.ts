import type { Group, Object3D, Vector3 } from 'three'
import type { PlotKit, Layout } from './plot.js'

export interface LinkZone {
  href: string
  near(worldPosition: Vector3): boolean
}
export function linkZone(
  object: Object3D,
  destination: string,
  options?: { viewer?: string; reach?: number },
): LinkZone

export type Factories = Record<string, () => Object3D>
export function plotGroup(
  GroupClass: new () => Group,
  kit: PlotKit,
  layout: Layout,
  factories: Factories,
): Group
