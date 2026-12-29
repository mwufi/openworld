# Player accounts in your game

New players get an account. Returning players get their old stats. Your game keeps its own player database, and Door only answers one question: who is this?

**Accounts are optional.** Doors work without them. Take the smallest step that gets you what you want. None of them installs a package.

| You want | You add | You get |
| --- | --- | --- |
| Players to walk in | Nothing here | Guests. No accounts, no server. |
| Stats without running a server | `"permissions": ["saves"]`, then [three SDK calls](#no-server) | Saves in the browser, and online for players who allow it. One account across devices. |
| Door players in a game that already has logins | [One request](#you-already-have-accounts) on your server | A returning player's ID. You keep your users, sessions and database. |
| Full accounts from scratch | [accounts.js](accounts.js) and your version of store.js | Guests who can upgrade, sessions, returning players and account linking |

You never build sign-up forms, password resets or a password database.

## No server

```js
signInButton.onclick = () => door.connect()
const { data, version } = await door.load() // null for a new player
await door.save({ coins: 12 }, 'main', version)
```

Without an account the same calls save in the player's browser. A guest's local save isn't copied to their account when they sign in, so load it before asking and save it again after. Players can edit their own saves. Use your own server for ranked play or anything worth cheating for.

## You already have accounts

Your page sends the token from `door.ticket()` to your server. This is the whole check, and any language that can make an HTTPS request can do it.

```js
const reply = await fetch(ISSUER + '/v1/player', { headers: { Authorization: 'Bearer ' + ticket } })
const who = await reply.json()
if (!reply.ok || who.issuer !== ISSUER || who.world !== MY_ORIGIN) throw Error('Sign in again')
const player = await findOrCreatePlayer(who.issuer, who.subject)
```

Check `who.world`. Without it, another game could replay its players' tickets to you. Then start a session the way you already do.

## Full accounts

The rest of this page covers the complete version. This folder is a working game, Coin Room, with the files to copy.

| File | Where it runs | What to do with it |
| --- | --- | --- |
| [accounts.js](accounts.js) | Your server | Copy it. This is the middleware. It only uses Node's built-in crypto. |
| [store.js](store.js) | Your server | Rewrite its four functions for your database. |
| [game/play/player.js](game/play/player.js) | Your game page | Copy it. It gets tickets and holds the session. |
| [server.js](server.js), [game/play/main.js](game/play/main.js) | Both | Read them to see it all connected. |

## Which identity service

The [public viewer](https://door-viewer.go-tools.workers.dev/) uses `https://door-players.go-tools.workers.dev`, so set that as your `issuer`. Your game needs no key or registration. To run your own, see [player-service](../player-service/). On your computer, the Compose demo runs one at `http://localhost:8084`.

## Who does what

| Layer | Knows | Never sees |
| --- | --- | --- |
| **Door link** | A public game URL and entrance | Who is walking through |
| **Viewer** | The player's Door session, and which games they approved | Your stats |
| **[Identity service](../player-service/)** | The account, and a separate random ID for each game | Your sessions |
| **Your game page** | A five-minute ticket, then your session | The player's Door session |
| **Your server** | The ID for your game, and everything you store about that player | IDs from other games, name or email |

A door is like a hyperlink, so it carries no identity. If links carried tokens, anyone who copied a link could copy the player too. The game asks the viewer for a ticket after the player arrives.

## The flow

```mermaid
sequenceDiagram
  participant P as Game page
  participant V as Door viewer
  participant I as Identity service
  participant S as Your server
  P->>V: door.ticket()
  alt Approved before
    V->>I: Request a ticket for this game's origin
    I-->>P: Signed ticket, five minutes
    P->>S: POST /door/session
    S->>I: Who is this ticket for?
    I-->>S: Player ID, and the game it was issued to
    S->>S: Find or create the player
    S-->>P: Your session and their stats
  else Guest, or first visit
    P->>S: POST /door/guest
    S-->>P: Guest session, play right away
    Note over P,V: Later the player chooses Sign in
    P->>V: door.connect() asks for approval
    P->>S: POST /door/session with ticket and guest session
    S-->>P: Same player, now with a login
  end
```

## Add it to your server

```js
import { doorAccounts } from './accounts.js'

const door = doorAccounts({
  issuer: 'https://id.example', // the one identity service you trust
  world: 'https://mygame.example', // your game's exact origin
  secret: process.env.GAME_SECRET, // at least 32 random characters
  store, // your version of store.js
})

app.use(door.middleware)
app.get('/me', door.required, (req, res) => res.json(req.player))
```

It adds three endpoints and sets `req.player` on every other request.

| Endpoint | Send | Result |
| --- | --- | --- |
| `POST /door/guest` | Nothing | A new guest player and a 30-day session |
| `POST /door/session` | `Door-Ticket`, and the guest session if there is one | The player and a one-hour session. `outcome` is `new`, `returning` or `guest-kept`. |
| `POST /door/link` | `Door-Ticket` and a signed-in session | Adds this Door account to that player |

Rate-limit `/door/guest` and clear out old guests, since anyone can create one.

To connect Door to a player who is already signed in to your game, call `door.linkPlayer(yourPlayerId, await door.verifyTicket(ticket))` from a route your own login protects. After that, Door opens the same player.

## Add it to your page

Put `"permissions": ["identity"]` in your `door.json`, then

```js
import { doorPlayer } from './player.js'

const accounts = doorPlayer(door, (state) => showStats(state))
signInButton.onclick = () => accounts.signIn()
await accounts.request('/coins')
```

Players who approved the game before are signed in without a prompt. Everyone else starts as a guest. The page sends its session in a header because your game runs in a frame on another site, where browsers often block cookies.

## Your tables

```sql
players (id, coins, created)               -- your ID, your stats
logins  (issuer, subject, player)          -- PRIMARY KEY (issuer, subject)
```

Keep stats under your own `players.id`, never under the Door ID. One player can then have several logins, and you can change identity service without moving any stats.

## What happens when…

| Situation | Result |
| --- | --- |
| A guest signs in for the first time | Their guest player becomes the account. The old guest session stops working. |
| A guest signs in to an account that already exists | The old account wins, and the guest player is left alone. Merging is your decision, because adding totals together lets people duplicate coins. |
| The identity service is down | People keep playing. Sign-in returns 503. Returning players without a session play as guests until it's back. |
| A player revokes your game while playing | The page switches to a guest right away. The old session token still expires within the hour. |
| They approve it again later | They keep the same ID and get their old stats back. |
| A player loses every passkey and wallet | They can't reach their Door account. If stats matter, offer a second login. `/door/link` can attach a new Door account to the same player. |
| You move your game to another domain | Every player gets a new ID. Link accounts before you move. |
| A player signs out of Door | Your session lasts until it expires, up to an hour. |

A ticket can be used more than once in its five minutes, because the viewer reuses it if the player reloads. It only works for your origin, and only over the HTTPS connection to your server. Stats sent by a game page can be faked, so let your server decide what earns a coin in a competitive game.

## Run it

Start the [Compose demo](../README.md#run-everything), then from this folder

```sh
npm start
```

In [Door](http://localhost:8080/), press **L** and enter `http://localhost:8089/`. Press **E** for a coin, then **V** to sign in. Reload the page and your coins are still there.

To check tickets without a request to the identity service, verify the signature yourself with a JWT library, as in [verify.js](../player-service/examples/verify.js).

`npm test` checks the server against the real identity service. It needs `npm ci` in [player-service](../player-service/) first. `npm run test:accounts` from the repository root plays through the whole flow in a browser.
