import { checkPlot } from '../../sdk/plot.js'
import { drawDistrict, tileAt, along } from '../../examples/market/draw.js'
import { $, el, button, tool, icon } from './ui.js'
import { assetRow, image } from './art.js'
const names = {
  noodles: 'Noodle bar',
  tea: 'Tea shop',
  arcade: 'Arcade',
  tree: 'Cherry tree',
  lantern: 'Lantern',
}

export function difference(a, b) {
  const key = (item) => [item.x, item.z, item.turn, item.piece].join(':')
  const before = new Set(a.layout.items.map(key)),
    after = new Set(b.layout.items.map(key))
  const plus = [...after].filter((id) => !before.has(id)).length
  const minus = [...before].filter((id) => !after.has(id)).length
  const art = [...new Set([...Object.keys(a.assets), ...Object.keys(b.assets)])].filter(
    (slot) =>
      a.assets[slot]?.rgba !== b.assets[slot]?.rgba || a.assets[slot]?.width !== b.assets[slot]?.width,
  )
  return { changed: !!(plus || minus || art.length), plus, minus, art }
}

export function builder(scene, change, scope = 'district') {
  const { kit } = scene
  const canMove = scope === 'district' || scope === 'layout'
  const c = $('scene')
  c.setAttribute(
    'aria-label',
    kit.columns +
      ' by ' +
      kit.rows +
      ' district.' +
      (canMove ? ' Use arrow keys to select tiles, Enter to place and Backspace to remove.' : ''),
  )
  const ctx = c.getContext('2d')
  const pick = el('canvas')
  pick.width = c.width
  pick.height = c.height
  const hit = pick.getContext('2d', { willReadFrequently: true })
  let history = [{ layout: scene.layout, assets: scene.assets }],
    index = 0
  let data = history[0],
    result,
    sign,
    editing = true
  let piece = kit.pieces[0].id,
    turn = 0,
    showRoute = true,
    marker,
    walkID,
    feedbackID,
    hoverKey
  let onPalette
  const arrow = ['↑', '→', '↓', '←']
  function stop() {
    cancelAnimationFrame(walkID)
    walkID = undefined
    $('walk').replaceChildren(button('Test walk', 'play', start, 'test'))
  }
  function start() {
    stop()
    marker = undefined
    $('walk').replaceChildren(
      button(
        'Stop',
        'stop',
        () => {
          stop()
          paint()
        },
        'test',
      ),
    )
    const began = performance.now()
    const duration = Math.min(8500, Math.max(2200, result.route.length * 510))
    let last = -Infinity
    function tick(now) {
      const t = Math.min((now - began) / duration, 1)
      if (now - last > 1000 / 30 || t === 1) {
        paint(along(result.route, t), t * 3)
        last = now
      }
      if (t < 1) walkID = requestAnimationFrame(tick)
      else {
        stop()
        feedback('The route is clear.', false)
      }
    }
    walkID = requestAnimationFrame(tick)
  }
  function paint(walker, time = 0) {
    drawDistrict(ctx, kit, data.layout.items, result, {
      detail: true,
      sign,
      path: showRoute,
      walker,
      time,
      cursor: marker?.tile,
      ghost: marker?.ghost,
      remove: marker?.remove,
    })
  }
  function feedback(message, bad = true) {
    const f = $('feedback')
    clearTimeout(feedbackID)
    f.hidden = !message
    f.textContent = message
    f.classList.toggle('bad', bad)
    feedbackID = setTimeout(() => (f.hidden = true), 3200)
  }
  const routeBtn = button(
    'Route',
    'route',
    () => {
      showRoute = !showRoute
      routeBtn.setAttribute('aria-pressed', String(showRoute))
      paint()
    },
    'route',
  )
  routeBtn.setAttribute('aria-pressed', 'true')
  routeBtn.title = 'Show the shortest path'
  const undo = tool('Undo', 'undo', () => jump(index - 1))
  const redo = tool('Redo', 'redo', () => jump(index + 1))
  function refresh() {
    result = checkPlot(editing ? kit : { ...kit, revision: data.layout.base }, data.layout)
    if (!result.ok) throw Error(result.error.message)
    sign = image(data.assets.sign)
    stop()
    marker = hoverKey = undefined
    feedback('')
    $('edit').replaceChildren(...(editing ? [undo, redo] : []))
    undo.disabled = !index
    redo.disabled = index >= history.length - 1
    $('summary').replaceChildren(
      el('span', '', icon('blocks'), data.layout.items.length + ' pieces'),
      el('span', 'grid-size', kit.columns + ' × ' + kit.rows + ' grid'),
    )
    if (editing && canMove) drawDistrict(hit, kit, data.layout.items, result, { picking: true })
    c.classList.toggle('edit', editing && canMove)
    c.tabIndex = editing && canMove ? 0 : -1
    paint()
  }
  function jump(next) {
    if (next < 0 || next >= history.length || !editing) return
    index = next
    data = history[index]
    refresh()
    change()
  }
  function save(next) {
    history = history.slice(0, index + 1)
    history.push(next)
    if (history.length > 65) history.shift()
    jump(history.length - 1)
  }
  function show(view) {
    editing = !view
    data = view || history[index]
    $('view').replaceChildren(routeBtn)
    refresh()
  }
  function at(e) {
    const r = c.getBoundingClientRect()
    const u = (e.clientX - r.left) / r.width,
      v = (e.clientY - r.top) / r.height
    const [x, z] = tileAt(kit, u, v)
    const pixel = hit.getImageData(Math.floor(u * pick.width), Math.floor(v * pick.height), 1, 1).data
    const remove = pixel[3] > 200 ? (pixel[0] << 16) + (pixel[1] << 8) + pixel[2] - 1 : -1
    if (piece === '_erase' && data.layout.items[remove]) {
      const item = data.layout.items[remove]
      return { x: item.x, z: item.z, remove }
    }
    return { x, z }
  }
  function propose({ x, z, remove }, erase = piece === '_erase') {
    const items = data.layout.items.slice()
    const tile = [x, z]
    if (x < 0 || z < 0 || x >= kit.columns || z >= kit.rows)
      return { error: 'Pick a tile inside the district.' }
    let ghost
    if (erase) {
      if (remove === undefined)
        remove = items.findIndex((item) => {
          const p = kit.pieces.find((p) => p.id === item.piece)
          return (
            x >= item.x &&
            z >= item.z &&
            x < item.x + (item.turn % 2 ? p.depth : p.width) &&
            z < item.z + (item.turn % 2 ? p.width : p.depth)
          )
        })
      if (!items[remove]) return { tile, error: 'Choose a piece to remove.' }
      items.splice(remove, 1)
    } else {
      ghost = { x, z, turn, piece }
      items.push(ghost)
    }
    const layout = { ...data.layout, items }
    const checked = checkPlot(kit, layout)
    return checked.ok ? { tile, layout, ghost, remove } : { tile, error: checked.error.message }
  }
  function place(proposed) {
    if (!editing) return
    if (proposed.error) return feedback(proposed.error)
    save({ ...data, layout: proposed.layout })
  }
  c.onpointermove = (e) => {
    if (!editing || !canMove || walkID || e.pointerType === 'touch') return
    const tile = at(e),
      key = [tile.x, tile.z, tile.remove].join()
    if (hoverKey === key) return
    hoverKey = key
    marker = propose(tile)
    paint()
  }
  c.onpointerleave = () => {
    hoverKey = marker = undefined
    if (!walkID) paint()
  }
  c.onclick = (e) => {
    if (editing && canMove) place(propose(at(e)))
  }
  function rotate() {
    if (!canMove || piece === '_erase') return
    turn = (turn + 1) % 4
    hoverKey = marker = undefined
    onPalette?.()
    paint()
  }
  c.onkeydown = (e) => {
    if (!editing || !canMove) return
    const [x, z] = marker?.tile || kit.entry
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (delta) {
      e.preventDefault()
      marker = propose({
        x: Math.max(0, Math.min(kit.columns - 1, x + delta[0])),
        z: Math.max(0, Math.min(kit.rows - 1, z + delta[1])),
      })
      c.setAttribute(
        'aria-label',
        'Tile ' + marker.tile.join(', ') + '. ' + (marker.error || 'Press Enter to change.'),
      )
      paint()
    }
    if (['Enter', ' ', 'Delete', 'Backspace'].includes(e.key)) {
      e.preventDefault()
      place(propose({ x, z }, piece === '_erase' || ['Delete', 'Backspace'].includes(e.key)))
      marker = propose({ x, z })
      paint()
    }
  }
  document.onkeydown = (e) => {
    if (!editing || document.querySelector('dialog[open]') || e.target?.tagName === 'INPUT') return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      jump(index + (e.shiftKey ? 1 : -1))
    }
    if (!e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'r') rotate()
  }
  function pieces(panel) {
    const grid = el('div', 'palette')
    const rotateBtn = button('Rotate', 'rotate', rotate, 'rotate')
    rotateBtn.title = 'Rotate clockwise (R)'
    const cards = new Map()
    for (const shape of [...kit.pieces, { id: '_erase' }]) {
      const erase = shape.id === '_erase'
      const name = erase ? 'Eraser' : Object.hasOwn(names, shape.id) ? names[shape.id] : shape.id
      const b = button(
        '',
        null,
        () => {
          piece = shape.id
          onPalette()
        },
        'piece',
      )
      b.dataset.piece = shape.id
      const thumbnail = el('canvas')
      thumbnail.width = 220
      thumbnail.height = 144
      const visual = erase ? el('div', 'eraser', icon('erase')) : thumbnail
      b.append(visual, el('span', '', name))
      if (!erase) b.append(el('small', '', shape.cost + ' pt'))
      else b.append(el('small', '', 'Remove'))
      cards.set(shape.id, { b, thumbnail, erase })
      grid.append(b)
    }
    onPalette = () => {
      for (const [id, { b, thumbnail, erase }] of cards) {
        b.setAttribute('aria-pressed', String(id === piece))
        if (!erase)
          drawDistrict(
            thumbnail.getContext('2d'),
            kit,
            [{ x: 0, z: 0, piece: id, turn: id === piece ? turn : 0 }],
            result,
            { solo: true },
          )
      }
      rotateBtn.disabled = piece === '_erase'
      rotateBtn.replaceChildren(icon('rotate'), 'Rotate ' + arrow[turn])
    }
    onPalette()
    const budget = el(
      'div',
      'budget',
      el('span', '', 'Build budget'),
      el('strong', '', result.cost + ' / ' + kit.budget + ' pt'),
    )
    const bar = el('progress')
    bar.max = kit.budget
    bar.value = result.cost
    bar.setAttribute('aria-label', 'Build budget')
    panel.append(
      el('div', 'panel-row', el('h2', '', 'Pieces'), rotateBtn),
      el('p', 'hint', 'Select a piece, then tap a tile.'),
      grid,
      budget,
      bar,
    )
  }
  function palette(panel) {
    if (canMove) pieces(panel)
    else
      panel.append(
        el('h2', '', 'Artwork'),
        el('p', '', 'Select the image to draw or upload your design. The layout is locked.'),
      )
    for (const slot of kit.textures ?? []) {
      if (scope !== 'district' && scope !== 'texture:' + slot) continue
      panel.append(
        assetRow(slot, data.assets[slot], (next) => {
          const assets = { ...data.assets }
          if (next) assets[slot] = next
          else delete assets[slot]
          if (JSON.stringify(assets).length > 131072)
            throw Error('Use smaller images to stay within the texture limit.')
          save({ ...data, assets })
        }),
      )
    }
  }
  show()
  return {
    get displayed() {
      return data
    },
    get draft() {
      return history[index]
    },
    get dirty() {
      return difference(scene, history[index]).changed
    },
    show,
    palette,
    stop,
    replace(next) {
      if (!editing) show()
      save(next)
    },
    reset() {
      history = [{ layout: scene.layout, assets: scene.assets }]
      jump(0)
    },
  }
}
