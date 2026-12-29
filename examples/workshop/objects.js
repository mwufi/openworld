import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile, rename, unlink, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AwsClient } from 'aws4fetch'
import { webAddress } from '../../sdk/links.js'

export const maxBytes = 4 * 1024 * 1024
export const digest = (buffer) => createHash('sha256').update(buffer).digest('hex')
const keyFor = (id, hash) => {
  if (!/^(market|[a-zA-Z0-9_-]{16})$/.test(id) || !/^[a-f0-9]{64}$/.test(hash))
    throw Error('Invalid object name.')
  return id + '-' + hash
}
const checked = (buffer, hash) => {
  if (buffer.byteLength > maxBytes || digest(buffer) !== hash) throw Error('Invalid stored object.')
  return buffer
}
function absent(error) {
  if (error.code !== 'ENOENT') throw error
  return null
}

export function files(dir) {
  const name = (id, hash) => join(dir, keyFor(id, hash))
  return {
    async get(id, hash) {
      const data = await readFile(name(id, hash)).catch(absent)
      return data && checked(data, hash)
    },
    async put(id, hash, bytes) {
      const path = name(id, hash)
      await mkdir(dir, { recursive: true, mode: 0o700 })
      const tmp = path + '.' + randomUUID() + '.tmp'
      try {
        await writeFile(tmp, checked(bytes, hash), { flag: 'wx', mode: 0o600 })
        await rename(tmp, path)
      } finally {
        await unlink(tmp).catch(absent)
      }
    },
    async remove(id, hash) {
      await unlink(name(id, hash)).catch(absent)
    },
  }
}

// The endpoint belongs to the operator. A game never supplies a bucket,
// redirect target, object key, credential or request header.
export function s3({
  endpoint,
  bucket,
  region,
  accessKeyId,
  secretAccessKey,
  sessionToken,
  prefix = 'door',
}) {
  const url = webAddress(endpoint)
  if (
    url.origin !== endpoint ||
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket ?? '') ||
    !/^[a-z0-9-]+$/.test(region ?? '') ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(prefix) ||
    !accessKeyId ||
    !secretAccessKey
  )
    throw Error('Check the Workshop S3 origin, region, credentials, bucket and prefix.')
  const client = new AwsClient({ service: 's3', region, accessKeyId, secretAccessKey, sessionToken })
  async function request(method, id, hash, body, contentType) {
    const path = endpoint + '/' + bucket + '/' + prefix + '/' + keyFor(id, hash)
    const headers = body ? { 'Content-Type': contentType, 'X-Amz-Content-Sha256': hash } : {}
    const signed = await client.sign(path, { method, headers, body })
    const response = await fetch(signed, { signal: AbortSignal.timeout(8000), redirect: 'error' })
    if (method === 'GET' && response.ok) {
      const chunks = []
      let length = 0
      for await (const chunk of response.body) {
        if ((length += chunk.length) > maxBytes) throw Error('Oversized object.')
        chunks.push(chunk)
      }
      return checked(Buffer.concat(chunks), hash)
    }
    await response.body?.cancel()
    if (response.status === 404 && method !== 'PUT') return null
    if (!response.ok) throw Error('Object store returned HTTP ' + response.status)
  }
  return {
    get: (id, hash) => request('GET', id, hash),
    put: (id, hash, bytes, type) => request('PUT', id, hash, checked(bytes, hash), type),
    remove: (id, hash) => request('DELETE', id, hash),
  }
}

export function store(data, env = process.env) {
  if (!env.WORKSHOP_S3_ENDPOINT) {
    if (Object.keys(env).some((k) => k.startsWith('WORKSHOP_S3_') && env[k]))
      throw Error('Set WORKSHOP_S3_ENDPOINT to use object storage.')
    return files(join(data, 'objects'))
  }
  return s3({
    endpoint: env.WORKSHOP_S3_ENDPOINT,
    region: env.AWS_REGION,
    bucket: env.WORKSHOP_S3_BUCKET,
    prefix: env.WORKSHOP_S3_PREFIX || 'door',
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    sessionToken: env.AWS_SESSION_TOKEN || undefined,
  })
}
