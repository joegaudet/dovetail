# dovetail

The Ruby gem of [Dovetail](https://joegaudet.com/dovetail/): the protocol, rooms, the store
feed, the doc relay, awareness and notifications, for any Rack app. Not released yet. For
Rails, use `dovetail-rails`.

```ruby
server = Dovetail::Server.new(
  authenticate: ->(token) { User.find_by(token: token) },
  authorize: ->(user, room, action) { true },
  handle_write: ->(write) { { ok: true } } # write: { user:, session:, room:, op: }
)

session = server.connect(sink) # sink: send_text(text), close(code, reason)
session.receive(frame)         # each frame from the wire
session.closed                 # when the wire closes

server.publish("note:1", { "data" => { "type" => "note", "id" => "1" } })
server.notify("u2", verb: "commented", actor: { "type" => "user", "id" => "u1" },
                    target: { "type" => "note", "id" => "1" })
```

| Part                            |                                                                   |
| ------------------------------- | ----------------------------------------------------------------- |
| `Dovetail::Protocol.parse`      | The trust boundary. The same checks and limits as `parseMessage`. |
| `Dovetail::Server`              | The rules of `docs/protocol.md` and ADR 0011, as the Node server. |
| `Dovetail::NotificationsApp`    | A Rack app: `GET /` (a page of notifications) and `POST /read-all`. |
| `MemoryNotificationStore`, `MemoryDocPersistence`, `MemoryFeedLog`, `LocalFanout` | The memory defaults. |

Call `server.sweep_awareness` from time to time to remove old awareness states.
