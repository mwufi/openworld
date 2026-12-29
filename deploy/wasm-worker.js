// Cloudflare limits a static file to 25 MiB and Godot's engine is larger.
// The deploy step stores it compressed. Every other file is served without
// running this Worker.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (!url.pathname.endsWith('.wasm')) return env.ASSETS.fetch(request)
    url.pathname += '.gz'
    const file = await env.ASSETS.fetch(new Request(url, request))
    if (!file.ok) return file
    const headers = new Headers(file.headers)
    headers.set('Content-Type', 'application/wasm')
    headers.set('Content-Encoding', 'gzip')
    return new Response(file.body, { status: file.status, headers, encodeBody: 'manual' })
  },
}
