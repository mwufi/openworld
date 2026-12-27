import { Group, Scene } from 'three'
import { CSS3DObject, CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js'

const postcard = `
  <style>
    #travelPass {
      width: 300px;
      --ink: #19335f;
      color: var(--ink);
      background: #fffef8;
      border-radius: 15px;
      border-top: 7px solid var(--tint);
      box-shadow: 0 2px 0 #c9d9db, 2px 11px 32px #0c214a54;
      padding: 17px 18px 18px;
      font: 600 14px/1.3 'Manrope Variable', sans-serif;
      cursor: text;
    }
    #travelPass, #travelPass * {
      user-select: text;
      -webkit-user-select: text;
      touch-action: manipulation;
    }
    #travelPass ::selection { background: #b6effc; color: #0b2155 }
    #travelPass small {
      font: 500 10.5px/1.3 'IBM Plex Mono', monospace;
      letter-spacing: 1px;
      text-transform: uppercase;
      color: #435c80;
    }
    #travelPass h2 { margin: 6px 0 4px; font-size: 24px; letter-spacing: -1px }
    #travelPass p { margin: 0; font-size: 13px; color: #435c80 }
    #travelPass svg {
      width: 74px; height: 78px;
      position: absolute; right: 14px; top: 11px;
      stroke-width: 1.6;
      pointer-events: none;
    }
    #travelPass .fields {
      border-top: 1px dashed #a4becc;
      padding-top: 12px;
      margin-top: 15px;
      display: grid;
      grid-template-columns: 1fr 44px;
      gap: 12px;
    }
    #travelPass label { min-width: 0; cursor: pointer }
    #travelPass input {
      display: block;
      margin-top: 5px;
      height: 42px; width: 100%;
      background: #f0f6fa;
      border: 1px solid #b0c7d6;
      border-radius: 8px;
      color: var(--ink);
      padding: 0 11px;
      font: italic 19px Georgia, serif;
    }
    #travelPass input:focus { outline: 2px solid #127ea9; outline-offset: 2px }
    #travelPass input::placeholder { color: #617993 }
    #travelPass #passColor { padding: 4px; cursor: pointer }
    #passColor::-webkit-color-swatch-wrapper { padding: 0 }
    #passColor::-webkit-color-swatch { border: 0; border-radius: 5px }
    #passColor::-moz-color-swatch { border: 0; border-radius: 5px }
  </style>
  <small>Azure Coast · Travel pass</small>
  <h2>Three.js CSS3D</h2>
  <p>Select this text or sign below.</p>
  <svg viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="42" cy="39" r="32" fill="var(--tint)" fill-opacity=".2" stroke="none"/>
    <circle cx="42" cy="39" r="35" stroke-dasharray="1 4"/>
    <path d="M10 58h63M14 63h55M19 68h46"/>
    <path d="M19 58V36a23 23 0 0 1 46 0v22H55V36a13 13 0 0 0-26 0v22Z" fill="#fffef8"/>
    <path d="M23 58V36a19 19 0 0 1 38 0v22M17 36h14m22 0h14M17 54h14m22 0h14"/>
    <path d="m42 10 6 7-6 7-6-7Z" fill="var(--tint)"/>
    <circle cx="42" cy="38" r="7" stroke="none" fill="var(--tint)"/>
    <path d="M32 48q5-2 10 0t10 0m-20 5q5-2 10 0t10 0"/>
  </svg>
  <div class="fields">
    <label><small>Signature</small>
      <input type="text" id="signature" maxlength="32" autocomplete="off" spellcheck="false" placeholder="Your name">
    </label>
    <label><small>Tint</small><input type="color" id="passColor" value="#00bed6"></label>
  </div>`

export function createExhibit(readOnly = false) {
  const renderer = new CSS3DRenderer()
  const layer = renderer.domElement
  const readout = document.getElementById('readout')
  // Same stack level as the look surface, later in DOM order. Outside the
  // CSS3DObject, pointer gestures still reach the game.
  Object.assign(layer.style, { position: 'absolute', inset: '0', zIndex: '2', pointerEvents: 'none' })
  layer.hidden = true
  document.getElementById('stage').append(layer)

  const element = document.createElement('section')
  element.id = 'travelPass'
  element.setAttribute('aria-label', 'Azure Coast travel pass')
  element.innerHTML = postcard
  const pass = new CSS3DObject(element)
  // CSS3DObject initially disables native selection.
  element.style.userSelect = 'text'
  const signature = element.querySelector('#signature')
  const tint = element.querySelector('#passColor')
  if (readOnly) {
    element.querySelector('p').textContent = 'Visitor on the coast'
    signature.readOnly = tint.disabled = true
  }
  const recolor = () => element.style.setProperty('--tint', tint.value)
  recolor()
  tint.addEventListener('input', recolor)
  signature.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === 'Escape') signature.blur()
  })

  const scene = new Scene()
  const hand = new Group()
  scene.add(hand)
  hand.add(pass)
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  let width, height
  let bob = 0

  function draw(camera, visible) {
    if (!visible) {
      if (!layer.hidden) {
        if (element.contains(document.activeElement)) document.activeElement.blur()
        layer.hidden = true
      }
      return
    }
    if (layer.hidden) layer.hidden = false
    if (width !== innerWidth || height !== innerHeight) {
      width = innerWidth
      height = innerHeight
      renderer.setSize(width, height)
    }

    // Keep a constant depth in the camera's frame. Convert screen offsets
    // into metres at that depth so the pass fits at every field of view.
    hand.position.copy(camera.position)
    hand.quaternion.copy(camera.quaternion)
    const depth = 1.1
    const unit = (2 * depth) / (height * camera.projectionMatrix.elements[5])
    const portrait = width < 700 && height > width
    const size = portrait
      ? Math.min(0.96, (width - 46) / 300, Math.max(0.76, height / 860))
      : Math.min(1.1, width / 940, Math.max(0.66, (height - 142) / 230))
    const x = portrait ? width * 0.47 : Math.max(178 * size + 14, width * 0.21)
    const top = readout && !readout.hidden ? 132 : 84
    const y = portrait
      ? top + 105 * size
      : Math.max(height * 0.51, Math.min(top + 115 * size, height - 120 * size))

    // Hold the paper steady while the user selects text or types.
    if (!still.matches && !element.matches(':hover, :focus-within')) {
      bob = Math.sin(performance.now() * 0.00165)
    }
    pass.position.set((x - width / 2) * unit, (height / 2 - y + bob * 3) * unit, -depth)
    pass.scale.setScalar(size * unit)
    pass.rotation.set(-0.045, portrait ? 0.085 : 0.19, 0.039 + bob * 0.008)
    renderer.render(scene, camera)
  }

  function clear() {
    signature.value = ''
    tint.value = tint.defaultValue
    recolor()
  }

  function personalize(player) {
    signature.value = player?.name || 'Explorer'
    tint.value = player?.color || '#00bed6'
    recolor()
  }
  return { draw, clear, personalize }
}
