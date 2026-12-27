// Doorway v1 guest adapter. No dependency on the host or on a rendering engine.
// The adapter owns the portal-relative pose. Your game calls present after
// applying its own movement rules. See docs/doorway-1.md for the wire format.
function joinDoorway() {
  const embedded = window.parent !== window
  let port,
    identity,
    visit = 0
  const state = {
    embedded,
    inside: !embedded,
    star: false,
    reset: false,
    action: false,
    inspect: false,
    pose: { x: 0, y: 1.6, z: -1.3, yaw: 0, pitch: 0, fov: 62 },
    axes: { forward: 0, side: 0, lift: 0 },
  }
  function receive({ data }) {
    if (!data || !Number.isSafeInteger(data.visit) || data.visit < visit) return
    if (data.type === 'preview' || data.type === 'enter') {
      if (!validPose(data.pose)) return
      visit = data.visit
      state.inside = data.type === 'enter'
      state.pose = { ...data.pose }
      state.star = data.star === true
      state.axes = { forward: 0, side: 0, lift: 0 }
      state.action = state.inspect = false
    } else if (data.visit === visit && state.inside && data.type === 'input') {
      const { forward, side, lift, yaw, pitch, fov } = data
      if (![forward, side, lift, yaw, pitch, fov].every(Number.isFinite)) return
      if (Math.max(Math.abs(forward), Math.abs(side), Math.abs(lift)) > 1 || fov < 20 || fov > 135) return
      Object.assign(state.pose, { yaw, pitch, fov })
      state.axes = { forward, side, lift }
      state.inspect = data.inspect === true
      if (data.action === true) state.action = true
    } else if (data.type === 'reset') {
      visit = data.visit
      state.reset = true
      state.inside = state.star = state.action = state.inspect = false
    }
  }
  function validPose(p) {
    return (
      !!p &&
      [p.x, p.y, p.z, p.yaw, p.pitch, p.fov].every(Number.isFinite) &&
      p.fov >= 20 &&
      p.fov <= 135 &&
      Math.hypot(p.x, p.y, p.z) < 10000
    )
  }
  if (embedded)
    window.addEventListener('message', (event) => {
      if (
        port ||
        event.source !== window.parent ||
        event.data?.protocol !== 'doorway/1' ||
        event.data?.type !== 'connect' ||
        !event.ports[0]
      )
        return
      // Add a parent origin allowlist here for games intended for selected hosts.
      if (document.referrer && event.origin !== new URL(document.referrer).origin) return
      port = event.ports[0]
      port.onmessage = receive
      if (identity) port.postMessage(identity)
    })
  state.fail = () => port?.postMessage({ type: 'error' })
  state.present = (gameInfo, pose, star, stats) => {
    state.pose = pose
    state.star = star
    if (!identity) {
      identity = { ...gameInfo, type: 'ready', protocol: 'doorway/1' }
      port?.postMessage(identity)
    }
    if (!port || !visit) return
    const exit = state.inside && pose.z >= 0
    if (exit && (pose.z > 0.5 || Math.abs(pose.x) > 1.6 || Math.abs(pose.y - 1.6) > 0.1)) {
      state.fail()
      return
    }
    port.postMessage({ type: exit ? 'exit' : 'frame', visit, pose, star, stats, inside: state.inside })
    if (exit) state.inside = false
  }
  return state
}
