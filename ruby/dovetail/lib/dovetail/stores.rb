# frozen_string_literal: true

module Dovetail
  # The stored CRDT updates of each document, as base64. The server does not read them. A host
  # gives its own store (a database) to keep them after a restart, and to share them between
  # processes.
  class MemoryDocPersistence
    def initialize
      @updates = Hash.new { |hash, key| hash[key] = [] }
      @lock = Mutex.new
    end

    def append(room, doc, update) = @lock.synchronize { @updates[[room, doc]] << update }
    def load(room, doc) = @lock.synchronize { @updates.fetch([room, doc], []).dup }
  end

  # The store feed of each room: the ops after a cursor, for a join with `since`. The cursors
  # are `c<n>`. This log is in memory: a Rails app uses `Dovetail::Rails::CacheFeedLog`.
  class MemoryFeedLog
    def initialize(history: 1000)
      @history = history
      @rooms = Hash.new { |hash, key| hash[key] = { seq: 0, log: [] } }
      @lock = Mutex.new
    end

    # Adds ops, and gives the cursor after them.
    def append(room, ops)
      @lock.synchronize do
        entry = @rooms[room]
        ops.each { |op| entry[:log] << [entry[:seq] += 1, op] }
        entry[:log].shift(entry[:log].size - @history) if entry[:log].size > @history
        "c#{entry[:seq]}"
      end
    end

    def cursor(room) = @lock.synchronize { "c#{@rooms[room][:seq]}" }

    # The entries `[seq, op]` after `seq`.
    def since(room, seq) = @lock.synchronize { @rooms[room][:log].select { |(at, _)| at > seq } }
  end

  # The notifications of each user (ADR 0009), in memory. The resources are JSON:API hashes
  # with string keys. A Rails app uses `Dovetail::Rails::RecordNotificationStore`.
  class MemoryNotificationStore
    FILTERS = {
      "all" => ->(n) { n["attributes"]["archivedAt"].nil? },
      "unread" => ->(n) { n["attributes"]["archivedAt"].nil? && n["attributes"]["readAt"].nil? },
      "archived" => ->(n) { !n["attributes"]["archivedAt"].nil? }
    }.freeze

    def initialize
      @users = Hash.new { |hash, key| hash[key] = [] }
      @lock = Mutex.new
    end

    def add(user_id, notification) = @lock.synchronize { @users[user_id] << copy(notification) }

    def get(user_id, id)
      @lock.synchronize { (found = find(user_id, id)) && copy(found) }
    end

    # A page of notifications, the newest first: `{ data:, next: }`. `next` is the `before` of
    # the older page, or nil.
    def list(user_id, filter: "all", before: nil, limit: 20)
      limit = limit.to_i.clamp(1, 100)
      @lock.synchronize do
        items = @users[user_id].reverse.select(&FILTERS.fetch(filter))
        if before
          at = items.index { |n| n["id"] == before }
          items = at ? items.drop(at + 1) : []
        end
        data = items.first(limit).map { |n| copy(n) }
        { data: data, next: items.size > limit ? data.last["id"] : nil }
      end
    end

    # Changes `readAt`, `seenAt` or `archivedAt`. Nil when the user has no such notification.
    def update(user_id, id, changes)
      @lock.synchronize do
        found = find(user_id, id) or next nil
        found["attributes"].merge!(changes.slice("readAt", "seenAt", "archivedAt"))
        copy(found)
      end
    end

    # Sets `readAt` on each unread notification, and gives the ones that changed.
    def mark_all_read(user_id, at)
      @lock.synchronize do
        changed = @users[user_id].select(&FILTERS["unread"])
        changed.each { |n| n["attributes"]["readAt"] = at }
        changed.map { |n| copy(n) }
      end
    end

    def unread_count(user_id) = @lock.synchronize { @users[user_id].count(&FILTERS["unread"]) }

    private

    def find(user_id, id) = @users[user_id].find { |n| n["id"] == id }
    def copy(notification) = Marshal.load(Marshal.dump(notification))
  end
end
