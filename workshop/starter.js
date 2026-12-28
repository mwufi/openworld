import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { checkPlot, unrealRows } from '../sdk/plot.js'
import { isMarket } from '../examples/market/draw.js'

const json = (data) => JSON.stringify(data).replaceAll('<', '\\u003c')

export function starter(dir, origin) {
  const root = join(dir, 'starter')
  const staticFiles = {}
  // Only include the application template. Project data can never set a path,
  // add an executable file or supply a script tag to the offline document.
  for (const file of readdirSync(root, { recursive: true })) {
    const name = file.replaceAll('\\', '/')
    if (
      name === 'README.md' ||
      name === 'Three-LICENSE.txt' ||
      name === 'Door-LICENSE.txt' ||
      (name.startsWith('door/') && (name.endsWith('.js') || name.endsWith('.d.ts')))
    ) {
      staticFiles[name] = readFileSync(join(root, file))
    }
  }
  const script = readFileSync(join(dir, 'preview/preview.js'), 'utf8').replace(/<\/script/gi, '<\\/script')
  const html = readFileSync(join(root, 'Preview.html'), 'utf8').replace(
    '<script id="viewer"></script>',
    () =>
      '<script>' +
      script +
      '</script>\n<!--\nDoor SDK and game starter code only\n' +
      staticFiles['Door-LICENSE.txt'] +
      '\nThree.js\n' +
      staticFiles['Three-LICENSE.txt'] +
      '\n-->',
  )
  return (snapshot) => {
    const project = origin + '/v1/projects/' + snapshot.id
    const market = isMarket(snapshot.kit)
    const data = json({ project, market, snapshot })
    const page = html.replace(
      '<script type="application/json" id="data"></script>',
      () => '<script type="application/json" id="data">' + data + '</script>',
    )
    const module =
      'export const project = ' +
      json(project) +
      '\nexport const market = ' +
      market +
      '\nexport const snapshot = ' +
      json(snapshot) +
      '\n'
    const rows = unrealRows(checkPlot(snapshot.kit, snapshot.layout).placements)
    // Store the bounded files directly. Avoid compressing the whole renderer for each visitor.
    return Buffer.from(
      zipSync(
        {
          ...staticFiles,
          'Preview.html': strToU8(page),
          'door/project.js': strToU8(module),
          'District.json': strToU8(JSON.stringify(snapshot) + '\n'),
          'Unreal.json': strToU8(JSON.stringify(rows, null, 2) + '\n'),
        },
        { level: 0 },
      ),
    )
  }
}
