# Rails

Two gems give Dovetail to Ruby apps:

- `dovetail`: the protocol, rooms, the store feed, the doc relay, awareness and notifications,
  for any Rack app.
- `dovetail-rails`: an ActionCable channel, model macros, notifications, the auth hooks and a
  generator. It passes the conformance suite over a real ActionCable server.

## Install

```bash
bundle add dovetail-rails
bin/rails generate dovetail:install
bin/rails db:migrate
```

The generator writes two files:

- `config/initializers/dovetail.rb`, with the hooks.
- A migration of the `dovetail_notifications` table.

## Configure the hooks

```ruby
# config/initializers/dovetail.rb
Dovetail::Rails.configure do |config|
  config.authenticate = ->(token) { User.find_by(dovetail_token: token) }
  config.authorize = ->(user, room, action) { user.can?(action, room) }
  config.handle_write = ->(write) { { ok: true } } # write: { user:, session:, room:, op: }
  config.notifications = Dovetail::Rails::RecordNotificationStore.new
  config.on_session_end = ->(info) { Rails.logger.info("left #{info[:rooms]}") }
end
```

The options are the options of `Dovetail::Server`: `authenticate`, `authorize`, `handle_write`,
`docs`, `merge_updates`, `notifications`, `limits`, `awareness_timeout`, `fanout`, `feed_log`,
`on_error` and `on_session_end`. They work as the hooks of the [Node server](node-server.md).

`config.on_session_end` gets a hash with `:id`, `:user` and `:rooms` one time, when the channel
unsubscribes. An exception of the hook goes to `on_error`.

## The channel

The client uses `@dovetail-ts/transport-cable`, which subscribes to `Dovetail::Channel`:

```ts
import { CableTransport } from '@dovetail-ts/transport-cable'

const transport = () => new CableTransport({ url: 'wss://example.com/cable' })
```

`receive` is the only action of the channel. Each frame is the string field `frame` of the cable
data. The gem checks the size of the string before it parses the JSON.

## broadcasts_dovetail

`broadcasts_dovetail` sends a record to the store feed after each commit, and a delete after a
destroy:

```ruby
class Note < ApplicationRecord
  broadcasts_dovetail to: ->(note) { "note:#{note.id}" }
end
```

- `to` is a room, a list of rooms, a method name or a proc.
- `type` is the JSON:API type. The default is the model name, as `note`.
- `document` is a proc that makes the document. The default document has the attributes of
  `as_json` without the primary key, with camelCase keys.

## notifies_dovetail

`notifies_dovetail` notifies users after the commit of a new record:

```ruby
class Comment < ApplicationRecord
  notifies_dovetail to: :recipient, verb: "commented", actor: :author, target: :note
end
```

- `to` gives a user or a list of users (records or ids).
- `actor` and `target` give a record or a JSON:API identifier. `target` is the record itself by
  default.
- Each one is a method name, a proc or a value. `on` is the commit event (`:create` by default).

To notify from other code, call `Dovetail::Rails.notify`:

```ruby
Dovetail::Rails.notify(user, verb: "mentioned", actor: author, target: note)
```

## The notification routes

Mount the notification routes for the inbox:

```ruby
# config/routes.rb
mount Dovetail::Rails.notifications_app, at: "/dovetail/notifications"
```

The app has `GET /` (a page of notifications) and `POST /read-all`. With this mount, give the
inbox `url: '/dovetail'`.

## The known limits

- A broadcast goes through ActionCable, so each process gets it (`CableFanout`).
- The feed cursors come from `Rails.cache` (`CacheFeedLog`). The cache must have an atomic
  `increment`.
- ActionCable runs the actions of a connection on a worker pool, so two frames can run in a
  different order. Set `config.action_cable.worker_pool_size = 1` when the order matters.
- With the Redis adapter, `stream_from` subscribes after the `ack` of a join goes out. A feed in
  that short time does not reach the new member.
- The awareness states and the default doc store are in the memory of each process. Give
  `config.docs` a shared store when you run more than one cable process.

## Rack without Rails

The `dovetail` gem has the same server for any Rack app:

```ruby
server = Dovetail::Server.new(
  authenticate: ->(token) { User.find_by(token: token) },
  authorize: ->(user, room, action) { true },
  handle_write: ->(write) { { ok: true } }
)

session = server.connect(sink) # sink: send_text(text), close(code, reason)
session.receive(frame)         # each frame from the wire
session.closed                 # when the wire closes

server.publish("note:1", { "data" => { "type" => "note", "id" => "1" } })
```

`Dovetail::NotificationsApp` is the Rack app of the notification routes. Call
`server.sweep_awareness` from time to time to remove old awareness states.
