import type { ValidPlot, PlotKit, Layout } from './plot.js'

export const workshopProtocol: 'door-workshop/1'
export interface Texture {
  width: number
  height: number
  /** Public, version-specific PNG URL. */
  href: string
}
export interface District extends ValidPlot {
  revision: number
  kit: PlotKit
  layout: Layout
  assets: Partial<Record<string, Texture>>
}
export interface LoadOptions {
  signal?: AbortSignal
  /** Milliseconds. Defaults to 5000. */
  timeout?: number
}
export function projectURL(value: string): { url: URL; id: string; revision: number | undefined }
export function validateDistrict(kit: PlotKit, scene: unknown, project: string): District
/** Fetch the public release and validate it against the game's own kit. */
export function loadDistrict(project: string, kit: PlotKit, options?: LoadOptions): Promise<District>
