import type { Pose, Threshold } from './geometry.js'

export type Permission = 'identity' | 'profile' | 'saves' | 'souvenirs' | 'inventory' | 'scores'
export type DoorSpec = Partial<Threshold> & { id: string; name?: string } & (
    { mode?: 'live'; href?: string } | { mode: 'link'; href: string }
  )

export interface Manifest {
  protocol: 'doorway/2'
  name: string
  runtime: string
  color?: string
  entrance?: string
  start?: Partial<Omit<Pose, 'fov'>>
  doors?: readonly DoorSpec[]
  permissions?: readonly Permission[]
  requires?: readonly ('webgl2' | 'gpu' | 'wasm' | 'webgpu' | (string & {}))[]
  preview?: { poster: string; video?: string } | { video: string; poster?: string }
}

export interface Ready {
  engine?: string
  movement?: string
  action?: string
  inspect?: string
  flight?: boolean
  composite?: 'cutout'
  hint?: string
}

export interface Profile {
  name: string
  color: string
}
/** Rejections from player services. Older viewers leave out the code. */
export interface ServiceError extends Error {
  /** Ask the player, try again later, or reload the save. */
  code?: 'permission' | 'offline' | 'conflict'
}
export interface Ticket {
  token: string
  /** Expiry time in milliseconds since the Unix epoch. */
  expires: number
  scopes: Permission[]
  subject: string
  issuer: string
  world: string
}
export interface Item {
  id: string
  name: string
  icon?: 'star' | 'gem' | 'key' | 'flag' | 'moon' | 'wave' | 'badge' | 'bolt'
}
export interface Souvenir extends Required<Item> {
  world: string
  issued: number
  verified: boolean
}
export interface PlayerView {
  player: Profile | null
  bag: Souvenir[]
}
export interface Score {
  score: number
  name: string
  mine: boolean
  achieved?: number
}
export interface Save<T extends object = Record<string, unknown>> {
  data: T | null
  version: number
  updated?: number | null
}

export interface Activation extends PlayerView {
  type: 'activate'
  visit: number
  pose: Pose
  doors: (Threshold & { id: string })[]
  reset?: boolean
  open?: string[]
}
export interface DoorEvents {
  enter: [visit: Activation]
  player: [profile: Profile | null]
  stay: [pose: Pose]
  reset: []
  leave: []
  suspend: []
}

export interface Door extends PlayerView {
  readonly active: boolean
  readonly paused: boolean
  readonly visible: boolean
  readonly occluded: boolean
  readonly bounds: [number, number, number, number] | null
  readonly axes: { forward: number; side: number; lift: number }
  /** Clear this flag when the game has consumed the action. */
  action: boolean
  readonly inspect: boolean
  pose: Pose

  /** Call once the engine can draw a frame. */
  ready(info?: Ready): void
  fail(): void
  open(id: string): boolean
  hasView(id: string): boolean
  on<E extends keyof DoorEvents>(event: E, handler: (...args: DoorEvents[E]) => void): () => boolean
  addDoor(spec: DoorSpec): void
  removeDoor(id: string): void
  cross(id: string): boolean
  /** Submit a mutable camera pose after drawing, including during a preview. */
  present(pose: Pose, stats?: string, action?: string): void

  connect(): Promise<PlayerView | null>
  ticket(): Promise<Ticket>
  /** Check loaded data before using it. The type argument doesn't validate saved values. */
  load<T extends object = Record<string, unknown>>(slot?: string): Promise<Save<T>>
  /** Supply a JSON object or null. Use the last read version to detect competing saves. */
  save<T extends object = Record<string, unknown>>(
    data: T | null,
    slot?: string,
    version?: number,
  ): Promise<Save<T>>
  collect(item: Item): Promise<Souvenir>
  inventory(): Promise<Souvenir[]>
  scores(board?: string): Promise<Score[]>
  submit(score: number, board?: string): Promise<Score[]>
}

/** Create once in your game frame before it finishes loading. Needs a browser, so don't call it during server rendering. */
export function createDoor(): Door
