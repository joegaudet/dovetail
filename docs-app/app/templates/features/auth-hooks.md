# Auth hooks

Dovetail has no auth logic of its own. The host app gives three hooks: one on the client and two
on the server.

| Hook                            | Side   | When it runs                                        |
| ------------------------------- | ------ | --------------------------------------------------- |
| `getToken()`                    | Client | Before each connection attempt.                     |
| `authenticate(token)`           | Server | At each `hello`: it gives the user of the token.    |
| `authorize(user, room, action)` | Server | At each join (`'join'`) and each write (`'write'`). |

## The client: getToken

```ts
await dovetail.configure({
  transport: () => new WebSocketTransport({ url: 'wss://example.com/dovetail/ws' }),
  getToken: () => session.token,
  user: { id: 'u1', name: 'Ana Lima', color: '#1d4ed8' },
})
```

- The connection calls `getToken()` before each attempt, and sends the token in the `hello`.
  The hook can return a promise.
- An `unauthorized` error means that the token expired. The connection closes, and the next
  attempt gets a new token.
- The notification inbox takes its own `getToken`, and sends `Authorization: Bearer <token>` with
  each HTTP request.

## The server: authenticate and authorize

On the Node server:

```ts
import { createDovetailServer } from '@dovetail-ts/server'

const server = createDovetailServer({
  authenticate: async token => users.findByToken(token), // { id } or null
  authorize: async (user, room, action) => canAccess(user, room, action), // 'join' | 'write'
})
```

On Rails:

```ruby
Dovetail::Rails.configure do |config|
  config.authenticate = ->(token) { User.find_by(dovetail_token: token) }
  config.authorize = ->(user, room, action) { user.can?(action, room) }
end
```

- `authenticate` gives the user (an object with an `id`), or null to refuse the `hello`. Without
  the hook, each user is null.
- `authorize` gives true or false. A refusal is an `error` with the code `forbidden`. Without the
  hook, each join and each write is allowed.
- A user can join only the own per-user room (`user:<id>`), whatever `authorize` answers.
- An exception in a hook goes to `onError`. The client gets an `internal` error with no detail.
  An `error` message never has the token or the text of a server exception.

## Write rules

`authorize` decides if a user can write to a room. `handleWrite` decides if the write itself is
valid: it can reject it with a 4xx status and JSON:API errors. Read
[Node server](../servers/node-server.md).
