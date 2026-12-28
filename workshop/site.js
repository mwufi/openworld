import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { send } from './service.js'
import { fail } from './validation.js'
import { starter } from './starter.js'

const escaped = (raw) => JSON.stringify(raw).replaceAll('<', '\\u003c')
export function portable(files, scene) {
  const script = files.js.replace(/<\/script/gi, '<\\/script')
  const checksum = createHash('sha256').update(script).digest('base64')
  const csp = `default-src 'none'; script-src 'sha256-${checksum}'; style-src 'unsafe-inline'; img-src blob: data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'`
  return (
    files.html
      .replace('<head>', () => '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '" />')
      .replace('<link rel="stylesheet" href="/editor.css" />', () => '<style>' + files.css + '</style>')
      .replace(
        '<!-- district -->',
        () => '<script type="application/json" id="snapshot">' + escaped(scene) + '</script>',
      )
      .replace('<script src="/editor.js"></script>', () => '<script>' + script + '</script>') +
    '\n<!--\n' +
    files.license.replaceAll('--', '- -') +
    '\n-->\n'
  )
}

export function editor(dir, repo, settings) {
  const kit = starter(dir, settings.origin)
  const read = (name) => readFileSync(join(dir, 'editor', name), 'utf8')
  const files = {
    html: read('index.html'),
    js: read('editor.js'),
    css: read('editor.css'),
    license: read('licenses.txt'),
  }
  const zipPath = join(dir, 'editor/game-template.zip')
  const template = existsSync(zipPath) && readFileSync(zipPath)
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
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; img-src 'self' data: blob:; font-src 'self' data:; style-src 'self' 'unsafe-inline'",
    )
    if (template && path === '/game-template.zip')
      return send(req, res, 200, template, 'application/zip', true)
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
        'attachment; filename="Door-' + scene.kit.plot + '-v' + scene.revision + '.html"',
      )
      return send(req, res, 200, portable(files, scene), 'text/html; charset=utf-8')
    }
    return send(req, res, 200, files.html, 'text/html; charset=utf-8')
  }
}
