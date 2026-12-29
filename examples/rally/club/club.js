import { signInWithDoor } from '../sdk/login.js'

const { api, client } = await fetch('/client.json').then((reply) => reply.json())
const login = signInWithDoor(api)
const button = document.querySelector('button')
const status = document.querySelector('#status')
function error(e) {
  button.disabled = false
  status.textContent = e instanceof TypeError ? 'Can’t reach Door. Try again or play as a guest.' : e.message
}
button.onclick = () => {
  button.disabled = true
  login.begin().catch(error)
}
const player = await login.finish().catch(error)
if (player) {
  button.hidden = true
  status.textContent = 'You’re signed in. Neon Rally can recognize you on your next visit.'
  document.querySelector('#play').href = client + '/#visit=' + encodeURIComponent(location.origin + '/')
  document.querySelector('section').hidden = false
  document.querySelector('#guest').hidden = true
  document.querySelector('code').textContent = player.subject
  // To create a real session, send player.ticket to your backend over
  // HTTPS and verify it there. Don’t trust a browser-supplied subject.
} else button.disabled = false
