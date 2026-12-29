import { button, close, download, fileButton, modal, p } from './ui.js'
import { designDistrict, templates } from './designer.js'
import { short } from '../../../sdk/links.js'

// A personal editor can open other layouts. A proposal file always belongs
// to the one district its owner invited the recipient to edit.
export function openLayouts({ original, check, unsaved, save, load }) {
  function choose(source = original) {
    if (!source?.kit || !source.layout) throw Error('Choose a layout saved by the editor.')
    const { kit, layout, assets = {} } = source
    const name = short(source.name, 56)
    check({ layout, assets }, kit)
    const enter = () => {
      close()
      load({ name, kit, layout, assets, revision: layout.base })
    }
    if (!unsaved) return enter()
    modal(
      'Keep your edits?',
      p('Opening ' + name + ' replaces this board. Save your current layout to edit it again later.'),
      button(
        'Save and switch',
        'export',
        () => {
          save()
          enter()
        },
        'primary',
      ),
      button('Discard and switch', null, enter, 'danger'),
      button('Keep editing', null, close, 'quiet'),
    )
  }
  modal(
    'Layouts',
    p('Build from scratch, start with an example or open a saved layout. Files stay on this device.'),
    button('New district', 'plus', () => designDistrict(choose), 'primary'),
    templates(choose),
    fileButton('Open layout', async (file) => choose(JSON.parse(await file.text()))),
  )
}

export function saveLayout({ name, kit }, { layout, assets }) {
  const serialized = (data) => new Blob([JSON.stringify(data) + '\n'], { type: 'application/json' })
  const data = serialized({ name, kit, layout, assets })
  if (data.size > 384 * 1024)
    throw Error('Reduce the number of pieces or the artwork size to save this layout.')
  download(kit.plot + '.json', data)
}
