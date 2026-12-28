// Both the viewer and the command-line checker enforce these limits on the
// decoded stream. A server can omit Content-Length or send compressed bytes.
export async function readPreview(response, kind) {
  const video = kind === 'video'
  const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  const types = video ? ['video/mp4', 'video/webm'] : ['image/png', 'image/jpeg', 'image/webp', 'image/avif']
  const max = video ? 8 : 2
  const limit = max * 1024 * 1024
  const oversized = 'The ' + kind + ' is too large for a preview. Keep it within ' + max + ' MiB.'
  if (!response.ok || !types.includes(type)) {
    await response.body?.cancel()
    throw Error('Check the ' + kind + ' URL and MIME type.')
  }
  if (Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel()
    throw Error(oversized)
  }
  const empty = 'The preview ' + kind + ' is empty.'
  if (!response.body) throw Error(empty)
  const chunks = []
  const reader = response.body.getReader()
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    if ((size += value.length) > limit) {
      await reader.cancel()
      throw Error(oversized)
    }
    chunks.push(value)
  }
  if (!size) throw Error(empty)
  return new Blob(chunks, { type })
}
