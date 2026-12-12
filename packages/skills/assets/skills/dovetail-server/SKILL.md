---
name: dovetail-server
description: Run and secure a Dovetail server, on Node (@dovetail-ts/server) or Rails (the dovetail and dovetail-rails gems). Use when you write the authenticate, authorize, handleWrite, validateUpdate or authorizeAwareness hooks, set limits or stores, run more than one server with a bus, publish records or notifications, use broadcasts_dovetail, or check a server before production.
---

# The Dovetail server

The Node server and the Rails gems follow the same rules and pass the same conformance suite.
The server trusts only its own hooks. Each frame of a client is untrusted data, and the server
checks it before use. Your hooks decide who the user is, what the user can do, and which data
is valid.

Full guide: https://ember-workbench.dev/dovetail/guide/servers/node-server.md and
https://ember-workbench.dev/dovetail/guide/servers/rails.md

## Node: start a server

```bash
pnpm add @dovetail-ts/server
```

```ts
import { createHash, timingSafeEqual } from 'node:crypto'
import { createDovetailServer, listen } from '@dovetail-ts/server'

/** The token is "<user id>.<secret>". The table keeps only the SHA-256 digest of the secret. */
async function authenticate(token: string | undefined) {
  const dot = token?.indexOf('.') ?? -1
  if (!token || dot < 1 || dot === token.length - 1) return null // Never query with a blank token.
  const user = await users.find(token.slice(0, dot))
  if (!user?.tokenDigest) return null
  const digest = createHash('sha256')
    .update(token.slice(dot + 1))
    .digest()
  const stored = Buffer.from(user.tokenDigest, 'hex')
  return stored.length === digest.length && timingSafeEqual(stored, digest) ? user : null
}

const server = createDovetailServer<User>({
  authenticate,
  // Only `true` allows. The action is 'join' or 'write'.
  authorize: async (user, room, action) => (await canAccess(user, room, action)) === true,
  handleWrite: async ({ user, id, room, op }) => {
    if (await writes.applied(id)) return { ok: true } // A resend after a lost ack.
    const document = await save(user, room, op)
    if (!document) return { ok: false, status: 422, errors: [{ title: 'Invalid' }] }
    await writes.markApplied(id)
    return { ok: true, document }
  },
  onError: error => logger.error(error),
  onWarning: warning => logger.warn(warning),
})
const { url, close } = await listen(server, { port: 3000, path: '/dovetail' })
```

`listen` serves the routes on Node with `ws`: `GET /ws`, `GET` and `POST /sse`,
`GET /notifications` and `POST /notifications/read-all`. To mount the routes in your own Hono
app, use `dovetailRoutes(server)`, and give your `ws` server
`maxPayload: server.limits.maxMessageBytes`.

## The hooks

| Hook                 | Rule                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| `authenticate`       | `(token) => user \| null`. Null refuses the `hello`. The server refuses a blank token before the hook. |
| `allowAnonymous`     | Set it only when anonymous users are permitted. Then the hook gets `undefined`.                        |
| `authorize`          | `(user, room, action) => boolean`. Only `true` allows: `undefined` refuses.                            |
| `handleWrite`        | `({ user, session, id, room, op }) => WriteResult`. Check each field. Reject with a 4xx status.        |
| `validateUpdate`     | `(update, { user, session, room, doc }) => boolean`. False or an exception refuses a doc update.       |
| `authorizeAwareness` | `(user, room, state) => state \| false`. The state to relay, or false to refuse it.                    |
| `onSessionEnd`       | `({ id, user, rooms }) => void`, one time when a connection closes.                                    |
| `onError`            | Gets each exception of a hook. The client gets only a safe `internal` error.                           |

Each hook can return a promise.

### authenticate

- Keep a digest of each token, not the token. Compare the digest in constant time
  (`timingSafeEqual` of `node:crypto`).
- Never give a missing or blank token to a database query. A query for a null token finds the
  first user with no token. Keep the blank check in the hook, also when the server checks it.

### authorize

- The server calls it with `'join'` for each join, and with `'write'` for each write, each
  `doc-update` and each `doc-sync` step 2. A user with only the join right can read a document
  but not change it.
- Return `true` only, with `=== true`. A function that returns a truthy object or `undefined`
  is an error.
- A server with `authenticate` and no `authorize` allows each action, and warns at the start.
- A user can join only the own per-user room `user:<id>`, whatever `authorize` gives.
- The server calls it for each update. Keep a cache when the hook is slow.

### handleWrite

- `authorize` decides who can write. `handleWrite` decides if the write is valid.
- `{ ok: true }` acks and feeds the op. `{ ok: true, document }` acks with the server document
  and feeds it; the client rebases on it. `{ ok: false, status, errors }` rejects with a 4xx
  status and JSON:API errors; the client rolls back and puts the write in the dead letters.
- `id` is the write id. The offline queue sends a write again with the same id after a lost ack.
  Keep the ids that you applied (a table with a unique key), and skip a resend:

```ts
const applied = new Set<string>() // In a real app: a table with a unique key.

const server = createDovetailServer({
  async handleWrite({ id, op }) {
    if (applied.has(id)) return { ok: true } // A resend: the change is in the database.
    const document = await save(op)
    applied.add(id)
    return { ok: true, document }
  },
})
```

### validateUpdate

The server stores the bytes of a doc update and does not read them. Give `validateUpdate` for
each CRDT engine that you use. For Yjs, apply the update to an empty document in a `try`:

```ts
import * as Y from 'yjs'

const server = createDovetailServer({
  mergeUpdates: updates => Y.mergeUpdates(updates),
  validateUpdate: update => {
    try {
      Y.applyUpdate(new Y.Doc(), update)
      return true
    } catch {
      return false
    }
  },
})
```

### authorizeAwareness

Presence names, colors and avatars are client data. Without this hook, the server sets only
`state.user.id` to the id of the user. With the hook, the server relays the state that the hook
gives and does not set the id, so set it in the hook:

```ts
const server = createDovetailServer<User>({
  authorizeAwareness: (user, room, state) => {
    if (!user) return false
    return { ...state, user: { id: user.id, name: user.name, color: user.color } }
  },
})
```

The author of a Tiptap comment is in the CRDT document, so it is client data too. Check the
thread data in your own server code when the author must be true.

## Push changes from your code

```ts
server.publish('note:1', { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } })
server.remove('note:1', { type: 'note', id: '2' })
await server.notify('u2', {
  verb: 'commented',
  actor: { type: 'user', id: 'u1' },
  target: { type: 'note', id: '1' },
})
```

- Call `publish` when a record changes outside Dovetail, for example in a job.
- A notification goes only to a per-user room. `publish` of a `notification` to another room
  throws. Use `notify`, `markRead`, `archive` and `markAllRead`.

## Stores and limits

- The memory stores (`MemoryDocPersistence`, `MemoryNotificationStore`) are for development and
  tests only. Give a `DocPersistence` (`append(room, doc, update)`, `load(room, doc)`) and a
  `NotificationStore` in production.
- `limits` has safe defaults. Keep them, or make them smaller: `maxMessageBytes` (1 MiB),
  `maxNameLength` (256), `maxOps` (1000), `maxDepth` (32), `maxRooms` (100), `feedHistory`
  (1000), `feedHistoryBytes` (1 MiB), `roomIdleMs`, `maxConnections` (10000), `maxQueue`
  (1000), `maxMessagesPerSecond` (200), `helloTimeoutMs` (10 s), `pingMs` and
  `maxBufferedBytes` (4 MiB).
- When the feed history of a room does not have each op after the cursor of a join, the `ack`
  has `reset: true`. The client must load the room again with its `reload` hook.
- The routes set no CORS headers. Serve the app and the server from one origin.
- More than one Node server process: give each server a `bus` (a `ServerBus`, for example on
  Redis or Postgres) and the same `docs` and `notifications` stores. The bus carries the feed,
  the doc updates, the awareness of each room and the frames of each `POST /sse`. A join with
  the cursor of another server gets `reset: true`. `MemoryServerBus` connects two servers in one
  test.
- On Postgres, use `@dovetail-ts/server/postgres`: `migrate(pool)`, `PostgresDocPersistence`,
  `PostgresNotificationStore`, and `PostgresServerBus.open({ db: pool, listener })`. The
  `listener` is `pgListener(connect)`, on a direct connection of its own (not a pooler in
  transaction mode), or a PGlite instance.
- On a Vercel Function, export `nodeServer(server, { path: '/dovetail' })` with the Postgres
  stores and bus. A WebSocket closes at `maxDuration`, and the client loads its rooms again.

## Rails

```bash
bundle add dovetail-rails
bin/rails generate dovetail:install
bin/rails db:migrate
```

```ruby
# config/initializers/dovetail.rb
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
  config.authorize = ->(user, room, action) { user.can?(action, room) == true }
  config.handle_write = ->(write) { NoteWrites.apply(write) } # write: { user:, session:, id:, room:, op: }
  # Your own check of the bytes for your CRDT engine. False or an exception refuses the update.
  config.validate_update = ->(update, context) { DocUpdateCheck.valid?(update, context) }
  config.authorize_awareness = lambda do |user, room, state|
    state.merge("user" => { "id" => user.id.to_s, "name" => user.name })
  end
  config.notifications = Dovetail::Rails::RecordNotificationStore.new
  config.on_error = ->(error) { Rails.logger.error(error) }
  config.on_warning = ->(message) { Rails.logger.warn(message) }
end

# config/routes.rb
mount Dovetail::Rails.notifications_app, at: "/dovetail/notifications"

class Note < ApplicationRecord
  broadcasts_dovetail to: ->(note) { "note:#{note.id}" }, attributes: %i[title body updated_at]
end

class Comment < ApplicationRecord
  notifies_dovetail to: :recipient, verb: "commented", actor: :author, target: :note
end

Dovetail::Rails.notify(user, verb: "mentioned", actor: author, target: note)
```

- The client uses `CableTransport` of `@dovetail-ts/transport-cable`.
- The hooks are the Node hooks in snake case: `authenticate`, `authorize`, `handle_write`,
  `validate_update`, `authorize_awareness`, `allow_anonymous`, `on_session_end`, `on_error`,
  `on_warning`. `authorize` allows only when it gives `true`.
- `handle_write` gets the write `id`. Skip a resend, as on Node.
- `broadcasts_dovetail` needs `attributes:` (an allowlist) or `document:`. Each member of the
  room gets the document. Give only the columns that each member can see.
- The feed cursors come from `Rails.cache`. The cache must have an atomic `increment`.
- The gems have no socket limits. Set the limits in ActionCable, the Rack server or a proxy.
- The awareness states and the default doc store are in the memory of each process. Give
  `config.docs` a shared store when you run more than one cable process.
- For Rack without Rails, use `Dovetail::Server.new(...)` of the `dovetail` gem.

## Security checklist

Do each step before production. Read
https://ember-workbench.dev/dovetail/guide/servers/security.md.

1. Give `authenticate`. Keep token digests, and compare them in constant time
   (`timingSafeEqual`, Ruby `secure_compare`). Never give a missing or blank token to a
   database query.
2. Give `authorize`. Make it return `true` only for a permitted user, room and action.
3. Check each write in `handleWrite`. Skip a resend with the write `id`.
4. Give `validateUpdate` for each CRDT engine that you use.
5. Give `authorizeAwareness` when the name of a user must come from your data. Set the user id
   in it.
6. Replace the memory stores (`MemoryDocPersistence`, `MemoryNotificationStore`, Ruby
   `MemoryFeedLog`).
7. Keep the default limits, or make them smaller. On Rails, set the socket limits in
   ActionCable or in a proxy.
8. Give your `ws` server `maxPayload: server.limits.maxMessageBytes`.
9. Serve the app and the server from one origin. The routes set no CORS headers.
10. Use `wss:` and `https:` URLs only.
11. On Rails, give `attributes:` to each `broadcasts_dovetail`.
12. Send `onError` and `onWarning` (Ruby `on_error`, `on_warning`) to your logs.
