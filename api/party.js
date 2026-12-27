// Browser-level presence, independent of game servers and sign-in.
// Room membership and coordinates exist only while a socket is open.
import { randomBytes } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { check, label, origin } from './core.js'

const nonce = () => randomBytes(12).toString('base64url')
function position(data, client, issuer) {
  check(typeof data.world === 'string')
  const url = new URL(data.world)
  check(
    url.origin !== client &&
      url.origin !== issuer &&
      data.world === origin(url.origin) + url.pathname &&
      data.world.length <= 1024,
  )
  // A public client must never offer an invite to a localhost service.
  check(new URL(client).protocol !== 'https:' || url.protocol === 'https:')
  const { x, y, z } = data
  check([x, y, z].every(Number.isFinite) && Math.hypot(x, y, z) < 10000)
  return { world: data.world, x, y, z }
}
export function parties(server, { client, issuer }) {
  const rooms = new Map()
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false })
  server.on('upgrade', (req, socket, head) => {
    if (req.headers.origin !== client || req.url !== '/v1/party' || sockets.clients.size >= 256) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    sockets.handleUpgrade(req, socket, head, join)
  })
  function send(peer, msg) {
    if (peer.readyState !== WebSocket.OPEN) return
    if (peer.bufferedAmount > 64000) return peer.terminate()
    peer.send(JSON.stringify(msg))
  }
  function join(ws) {
    let room,
      code,
      member,
      count = 0,
      start = Date.now()
    const timeout = setTimeout(() => ws.close(1008, 'Join a party first.'), 9000)
    ws.alive = true
    ws.on('pong', () => {
      ws.alive = true
    })
    const broadcast = (msg) => {
      for (const peer of room.keys()) if (peer !== ws) send(peer, msg)
    }
    ws.on('message', (bytes, binary) => {
      try {
        if (ws.readyState !== WebSocket.OPEN) return
        if (Date.now() - start >= 1000) {
          start = Date.now()
          count = 0
        }
        check(!binary && ++count <= 20)
        const data = JSON.parse(bytes.toString())
        if (!room) {
          check(data.type === 'join' && typeof data.color === 'string' && /^#[a-f0-9]{6}$/i.test(data.color))
          const name = label(data.name, 24)
          if (data.code === undefined) {
            code = nonce()
            room = new Map()
            rooms.set(code, room)
          } else {
            check(typeof data.code === 'string')
            code = data.code
            const found = rooms.get(code)
            if (!found || found.size >= 8) return ws.close(1008, 'This party is full or has ended.')
            room = found
          }
          clearTimeout(timeout)
          member = { id: nonce(), name, color: data.color }
          send(ws, { type: 'joined', id: member.id, code, peers: [...room.values()] })
          room.set(ws, member)
        } else {
          check(data.type === 'position')
          Object.assign(member, position(data, client, issuer))
        }
        broadcast({ type: 'peer', member })
      } catch {
        ws.close(1008, 'Invalid party message.')
      }
    })
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clearTimeout(timeout)
      if (!room || !member) return
      room.delete(ws)
      if (room.size === 0) rooms.delete(code)
      else broadcast({ type: 'left', id: member.id })
    })
  }
  const checkPeers = setInterval(() => {
    for (const peer of sockets.clients) {
      if (!peer.alive) peer.terminate()
      else {
        peer.alive = false
        peer.ping()
      }
    }
  }, 25000)
  checkPeers.unref()
  server.on('close', () => clearInterval(checkPeers))
  return () => {
    for (const peer of sockets.clients) peer.terminate()
  }
}
