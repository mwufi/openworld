// A capability declares the feature a game actually needs. No GPU model,
// benchmark or fingerprint leaves the browser.
const labels = {
  webgl2: 'WebGL 2',
  webgpu: 'WebGPU',
  wasm: 'WebAssembly',
  gpu: 'hardware graphics acceleration',
}

function webgl(accelerated) {
  try {
    const c = document.createElement('canvas')
    c.width = c.height = 1
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: accelerated })
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    return !!gl
  } catch {
    return false
  }
}
async function adapter() {
  if (!navigator.gpu) return null
  let timer
  try {
    return await Promise.race([
      navigator.gpu.requestAdapter(),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), 3000)
      }),
    ])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export function deviceCheck({
  checkGL = webgl,
  getAdapter = adapter,
  wasm = typeof WebAssembly === 'object',
} = {}) {
  const available = new Map()
  const once = (key, fn) => {
    if (!available.has(key)) available.set(key, fn())
    return available.get(key)
  }
  return async (requires = []) => {
    const missing = []
    const gpu = requires.includes('webgpu') ? await once('webgpu', getAdapter) : null
    for (const flag of requires) {
      let ok = false
      if (flag === 'webgl2') ok = once('webgl2', () => checkGL(false))
      if (flag === 'wasm') ok = wasm
      if (flag === 'webgpu') ok = !!gpu
      if (flag === 'gpu') {
        if (requires.includes('webgpu')) {
          const fallback = gpu?.info?.isFallbackAdapter ?? gpu?.isFallbackAdapter
          ok = !!gpu && fallback === false
        } else ok = once('accelerated', () => checkGL(true))
      }
      if (!ok) missing.push(Object.hasOwn(labels, flag) ? labels[flag] : flag)
    }
    return missing
  }
}

export class Unsupported extends Error {
  constructor(info, missing) {
    super('This game needs ' + missing.join(' and ') + '.')
    this.info = info
  }
}
