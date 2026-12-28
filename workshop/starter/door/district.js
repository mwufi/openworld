// You own the kit in this folder. A remote update may change placements and art,
// but it can never add a new piece type or grant a higher budget.
import { loadDistrict } from './sdk/workshop.js'
import { checkPlot } from './sdk/plot.js'
import { snapshot, project } from './project.js'

export { snapshot, project }

export async function readDistrict({ source = 'latest', signal, timeout } = {}) {
  if (!['latest', 'pinned', 'bundled'].includes(source)) throw Error('Unknown district source.')
  const { kit, layout, assets, revision } = snapshot
  if (source !== 'bundled') {
    const url = source === 'pinned' ? project + '/revisions/' + revision : project
    try {
      const data = await loadDistrict(url, kit, { signal, timeout })
      return { ...data, source }
    } catch (err) {
      if (signal?.aborted) throw err
      console.warn('Using the bundled district.', err.message)
    }
  }
  const result = checkPlot(kit, layout)
  if (!result.ok) throw Error(result.error.message)
  return { kit, layout, assets, revision, source: 'bundled', ...result }
}
