import { el, button, icon } from './icons.js'

const palette = {
  Lime: '#b9f283',
  Mint: '#55d5b2',
  Sky: '#87cbff',
  Lavender: '#c6acff',
  Rose: '#ff9fb6',
  Gold: '#ffcf75',
}

// Keep the custom color picker alongside the quick choices. Preview the
// color locally until the player explicitly saves or creates an account.
export function profileFields(profile) {
  const form = el('form', 'profile-editor')
  const head = el('div', 'profile')
  const portrait = el('span', 'avatar')
  const name = el('input')
  name.value = profile.name
  name.maxLength = 24
  name.required = true
  name.autocomplete = 'nickname'
  name.pattern = '.*\\S.*'
  name.title = 'Enter a display name.'
  const field = el('label', 'field', 'Display name')
  field.append(name)
  head.append(portrait, field)

  const choices = el('fieldset', 'palette')
  const colors = el('div')
  const color = el('input')
  color.type = 'color'
  color.value = profile.color
  color.setAttribute('aria-label', 'Player color')
  color.title = 'Choose another color'
  choices.append(el('legend', '', 'Player color'), colors)
  function preview() {
    portrait.style.setProperty('--avatar', color.value)
    for (const swatch of colors.querySelectorAll('button')) {
      swatch.setAttribute('aria-pressed', String(swatch.value === color.value))
    }
  }
  for (const [label, value] of Object.entries(palette)) {
    const swatch = button(
      '',
      () => {
        color.value = value
        preview()
      },
      'swatch',
    )
    swatch.setAttribute('aria-label', label)
    swatch.title = label
    swatch.style.setProperty('--choice', value)
    swatch.value = value
    swatch.append(icon('check'))
    colors.append(swatch)
  }
  colors.append(color)
  color.oninput = preview
  preview()
  form.append(head, choices)
  return { form, name, color }
}
