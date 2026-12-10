# dovetail-rails

The Rails gem of [Dovetail](https://ember-workbench.dev/dovetail/): an ActionCable channel, model
broadcast, notifications, the auth hooks and a generator. Not released yet. It passes
`@dovetail-ts/conformance` over a real ActionCable server.

```bash
bin/rails generate dovetail:install   # the initializer and the notifications table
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
  config.authorize = ->(user, room, action) { user.can?(action, room) }
  config.notifications = Dovetail::Rails::RecordNotificationStore.new
  config.on_session_end = ->(info) { Rails.logger.info("left #{info[:rooms]}") } # when a channel unsubscribes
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

Never give a missing or blank token to a database query: `User.find_by(dovetail_token: nil)`
finds the first user with no token. The server refuses a missing or blank token before it calls
`authenticate`, unless `config.allow_anonymous = true`. Keep the check in the hook too.

`broadcasts_dovetail` needs `attributes:` (an allowlist) or `document:`. It never sends each
column of the record.

The client uses `@dovetail-ts/transport-cable`, which subscribes to `Dovetail::Channel`.

- A broadcast goes through ActionCable, so each process gets it (`CableFanout`).
- The feed cursors come from `Rails.cache` (`CacheFeedLog`). The cache must have an atomic
  `increment`.
- When the cache does not have each op after the `since` of a join (an entry expired, the
  cursor is older than the history, or the cache was cleared), the `ack` has `reset: true` and
  the client loads the room again.
- The process runs one sweep of the old awareness states each 5 s, when the server starts.
- ActionCable logs the data of each action. The channel hides the token of a `hello` frame in
  that log line (`"token":"[FILTERED]"`).
- ActionCable runs the actions of a connection on a worker pool, so two frames can arrive in a
  different order. `@dovetail-ts/transport-cable` numbers each frame (`seq`), and the channel
  runs the frames of a connection in that order. A frame with no number runs at once.
- The `ack` of a join goes out only when the stream of the room is live (the pubsub adapter
  confirms the subscription). Thus a new member gets each broadcast after the join, with each
  adapter. The order of a broadcast and the `ack` is fixed only with a worker pool of 1 (see
  above).
- The awareness states and the default doc store are in the memory of each process. Give
  `config.docs` a shared store when you run more than one cable process.
