import type { PlotKit, Layout } from './sdk/plot.js'

export interface Pixels {
  width: number
  height: number
  /** Base64, four bytes per pixel in RGBA order. */
  rgba: string
}

export interface Snapshot {
  protocol: 'door-workshop/1'
  id: string
  name: string
  revision: number
  published: number
  kit: PlotKit
  layout: Layout
  assets: Partial<Record<string, Pixels>>
}

export const project: string
export const market: boolean
export const snapshot: Snapshot
