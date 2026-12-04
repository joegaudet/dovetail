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
  # The token is "<user id>.<secret>". The table keeps only the SHA-256 digest of the secret.
  config.authenticate = lambda do |token|
    id, secret = token.to_s.split(".", 2)
    next nil if id.blank? || secret.blank?

    user = User.find_by(id: id)
    digest = Digest::SHA256.hexdigest(secret)
    user if user&.dovetail_token_digest &&
            ActiveSupport::SecurityUtils.secure_compare(user.dovetail_token_digest, digest)
  end
  config.authorize = ->(user, room, action) { user.can?(action, room) }
end
```

- `authenticate` gives the user (an object with an `id`), or null to refuse the `hello`. Without
  the hook, each user is null.
- The server refuses a missing or blank token before it calls `authenticate`. Set
  `allowAnonymous: true` (Ruby: `allow_anonymous: true`) to give such a token to the hook as
  `undefined` (Ruby: `nil`). Never give a blank token to a database query:
  `User.find_by(dovetail_token: nil)` finds the first user with no token.
- Keep a digest of each token, not the token, and compare it in constant time
  (`ActiveSupport::SecurityUtils.secure_compare`).
- `authorize` gives true or false. Only `true` allows: `undefined` or another value refuses. A
  refusal is an `error` with the code `forbidden`. Without the hook, each join and each write is
  allowed, and a server with `authenticate` warns at the start (`onWarning`, Ruby `on_warning`).
- The server calls `authorize` with `write` for each write, each `doc-update` and each `doc-sync`
  step 2.
- The names in presence and comments are client data. The server sets `state.user.id` of each
  awareness state to the id of the authenticated user. `authorizeAwareness(user, room, state)`
  (Ruby `authorize_awareness`) can change a state or refuse it.
- A user can join only the own per-user room (`user:<id>`), whatever `authorize` answers.
- An exception in a hook goes to `onError`. The client gets an `internal` error with no detail.
  An `error` message never has the token or the text of a server exception.

## Write rules

`authorize` decides if a user can write to a room. `handleWrite` decides if the write itself is
valid: it can reject it with a 4xx status and JSON:API errors. Read
[Node server](../servers/node-server.md).
