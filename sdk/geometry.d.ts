/** Meters. Y points up. */
export interface Point {
  x: number
  y: number
  z: number
}
export interface Threshold extends Point {
  /** Radians about +Y. */
  yaw: number
}
export interface Pose extends Threshold {
  /** Radians, within ±π/2. */
  pitch: number
  /** Vertical field of view in degrees. */
  fov: number
}
export const width: 3.6
export const spring: 3.1
export const height: number
export const eye: 1.6
export function clamp(x: number, lo: number, hi: number): number
export function wrap(radians: number): number
export function validPose(value: unknown): value is Pose
export function local(point: Point, door: Threshold): Point
export function world(point: Point, door: Threshold): Point
export function through(pose: Pose, from: Threshold, to: Threshold): Pose
export function fits(point: Pick<Point, 'x' | 'y'>): boolean
export function atExit(pose: Pose, door: Threshold): boolean
export function arrive(pose: Pose, from: Threshold, to: Threshold): Pose
export function entrance(door: Threshold, fov: number): Pose
/** The world direction under a screen point. Supply x and y from 0 to 1. */
export function aim(
  pose: Pose,
  aspect: number,
  x: number,
  y: number,
): { x: number; y: number; z: number }
