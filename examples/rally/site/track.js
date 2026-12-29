// The road runs into negative Z. The coast remains at the start line.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export const distance = 240
const lanes = [0, -1, -1, 0, 1, 1, 0, -1, 0, 1, 0, -1, 0, 1, 0]
export function race() {
  return {
    markers: lanes
      .map((lane, i) => ({ x: lane * 2.9, at: 16 + i * 15, gem: true }))
      .concat(
        lanes
          .slice(1)
          .map((lane, i) => ({ x: (lane === 0 ? (i % 2 ? 1 : -1) : 0) * 2.9, at: 31 + i * 15, gem: false })),
      )
      .sort((a, b) => b.at - a.at),
    speed: 0,
    elapsed: 0,
    turbo: 0,
    boosts: 3,
    score: 0,
    gems: 0,
    crash: 0,
    flash: 0,
    done: false,
  }
}
export function move(state, pose, axes, action, dt, open) {
  const { yaw } = pose
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  const away = cos * axes.forward + sin * axes.side
  const steer = cos * axes.side - sin * axes.forward
  const before = -pose.z
  state.crash = Math.max(0, state.crash - dt)
  state.flash = Math.max(0, state.flash - dt)
  state.turbo = Math.max(0, state.turbo - dt)
  if (action && state.boosts > 0 && !state.turbo && !state.done) {
    state.turbo = 1.8
    state.boosts--
  }
  const throttle = clamp(away, -1, 1)
  const target = throttle * (throttle < 0 ? 26 : state.crash ? 6 : state.turbo ? 40 : 18)
  if (!target || Math.sign(target) !== Math.sign(state.speed)) state.speed = 0
  state.speed += (target - state.speed) * Math.min(1, dt * 3.6)
  let at = clamp(before + state.speed * dt, open ? -0.25 : 0.6, distance + 2)
  const bound = 1.51 + 3 * clamp((at - 0.6) / 6, 0, 1)
  let x = clamp(pose.x + steer * dt * 7.9, -bound, bound)
  // The garage exit narrows to the same walkable opening as other games.
  if (at < 6 && state.speed < 0) x *= Math.max(0, 1 - dt * 4)
  if (!state.done) {
    if (at > 4) state.elapsed += dt
    for (const m of state.markers) {
      // Swept test so turbo and slower frame rates can't skip a marker.
      if (m.used || m.at <= before || m.at > at) continue
      m.used = true
      if (Math.abs(x - m.x) > (m.gem ? 1.6 : 1.12)) continue
      if (m.gem) {
        state.gems++
        state.flash = 0.3
        state.score += 100
      } else if (!state.turbo) {
        state.crash = 0.85
        state.speed = 4
        state.score = Math.max(0, state.score - 50)
      }
    }
    if (at >= distance) {
      state.done = true
      state.score += Math.max(0, Math.round(1500 - state.elapsed * 70))
    }
  }
  return { ...pose, x, y: 1.6, z: -at }
}
