import { signInWithDoor } from '../sdk/login.js'

const { api } = await fetch('/client.json').then((reply) => reply.json())
const login = signInWithDoor(api)
const button = document.querySelector('button')
const status = document.querySelector('#status')
function error(e) {
  button.disabled = false
  status.textContent = e.message
}
button.onclick = () => {
  button.disabled = true
  login.begin().catch(error)
}
const player = await login.finish().catch(error)
if (player) {
  button.hidden = true
  status.textContent = 'You’re signed in. Here’s your player ID for Neon Rally.'
  document.querySelector('code').textContent = player.subject
  // To create a real session, send player.ticket to your backend over
  // HTTPS and verify it there. Don’t trust a browser-supplied subject.
} else button.disabled = false
