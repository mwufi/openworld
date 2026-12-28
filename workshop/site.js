import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { send } from './service.js'
import { fail } from './validation.js'
import { starter } from './starter.js'

const escaped = (raw) => JSON.stringify(raw).replaceAll('<', '\\u003c')
const scriptTag = (source) => source.replace(/<\/script/gi, '<\\/script')
const permit = (script) => "'sha256-" + createHash('sha256').update(script).digest('base64') + "'"
const policy = (rules) => '<meta http-equiv="Content-Security-Policy" content="' + rules + '" />'
const privatePage = (scripts) =>
  "default-src 'none'; script-src " +
  scripts +
  "; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
export function portable(files, scene) {
  const script = scriptTag(files.js)
  const csp = privatePage(permit(script) + ' ' + files.roomHash) + "; frame-src 'self'"
  return (
    files.html
      .replace('<head>', () => '<head>' + policy(csp))
      .replace('<link rel="stylesheet" href="/editor.css" />', () => '<style>' + files.css + '</style>')
      .replace(
        '<!-- district -->',
        () =>
          '<script type="application/json" id="snapshot">' +
          escaped(scene) +
          '</script>' +
          '<script type="application/json" id="room-template">' +
          escaped(files.room) +
          '</script>',
      )
      .replace('<script src="/editor.js"></script>', () => '<script>' + script + '</script>') +
    '\n<!--\n' +
    files.license.replaceAll('--', '- -') +
    '\n-->\n'
  )
}

export function editorFiles(dir) {
  const read = (name) => readFileSync(join(dir, 'editor', name), 'utf8')
  const files = {
    html: read('index.html'),
    js: read('editor.js'),
    css: read('editor.css'),
    license: read('licenses.txt'),
  }
  const game = scriptTag(read('room.js'))
  files.roomHash = permit(game)
  files.room = read('room.html')
    .replace('<!-- policy -->', () => policy(privatePage(files.roomHash)))
    .replace(
      '<!-- engine -->',
      () => '<script>' + game + '</script>\n<!--\n' + files.license.replaceAll('--', '- -') + '\n-->',
    )
  return files
}

export function editor(dir, repo, settings) {
  const kit = starter(dir, settings.origin)
  const files = editorFiles(dir)
  const playtest = Buffer.from(JSON.stringify(files.room))
  const zipPath = join(dir, 'editor/game-template.zip')
  const template = existsSync(zipPath) && readFileSync(zipPath)
  const sdk = readFileSync(join(dir, 'editor/door.tgz'))
  const mime = {
    '/editor.js': ['js', 'text/javascript'],
    '/editor.css': ['css', 'text/css'],
    '/licenses.txt': ['license', 'text/plain'],
  }
  return (req, res, path) => {
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' " +
        files.roomHash +
        "; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'",
    )
    if (template && path === '/game-template.zip')
      return send(req, res, 200, template, 'application/zip', true)
    if (path === '/sdk/door.tgz') {
      res.setHeader('Content-Disposition', 'attachment; filename="door.tgz"')
      return send(req, res, 200, sdk, 'application/gzip', true)
    }
    if (path === '/playtest.json') return send(req, res, 200, playtest, 'application/json', true)
    if (path === '/settings.json') return send(req, res, 200, { ...settings, exportGame: !!template })
    if (Object.hasOwn(mime, path)) {
      const [name, type] = mime[path]
      return send(req, res, 200, files[name], type + '; charset=utf-8', true)
    }
    const archive = /^\/p\/(market|[\w-]{16})\/starter\/(0|[1-9]\d{0,9})\.zip$/.exec(path)
    if (archive) {
      const scene = repo.read(archive[1], Number(archive[2]))
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="Door-' + scene.kit.plot + '-v' + scene.revision + '.zip"',
      )
      return send(req, res, 200, kit(scene), 'application/zip')
    }
    const match = /^\/p\/(market|[\w-]{16})(?:\/(builder\.html)?)?$/.exec(path)
    if (!match && path !== '/') fail(404, 'missing', 'This page isn’t available.')
    if (match?.[2]) {
      const scene = repo.read(match[1])
      res.setHeader(
        'Content-Disposition',
        scene.id === 'market'
          ? 'attachment; filename="Door-Workshop.html"'
          : 'attachment; filename="Door-' + scene.kit.plot + '-v' + scene.revision + '.html"',
      )
      return send(req, res, 200, portable(files, scene), 'text/html; charset=utf-8')
    }
    return send(req, res, 200, files.html, 'text/html; charset=utf-8')
  }
}
