# frozen_string_literal: true

module Dovetail
  # A store refuses a change over its size limit. The server answers it with `too-large`.
  class TooLarge < StandardError; end

  # The stored CRDT updates of each document, as base64. The server does not read them. This
  # store is for development and tests only: a host gives its own store (a database) to keep the
  # updates after a restart and to share them between processes. `max_doc_bytes` limits each
  # document (default 16 MiB of base64).
  class MemoryDocPersistence
    def initialize(max_doc_bytes: 16 * 1024 * 1024)
      @max_doc_bytes = max_doc_bytes
      @updates = {}
      @lock = Mutex.new
    end

    def append(room, doc, update)
      @lock.synchronize do
        entry = (@updates[[room, doc]] ||= { list: [], bytes: 0 })
        raise TooLarge, "The document is larger than #{@max_doc_bytes} bytes." if entry[:bytes] + update.bytesize > @max_doc_bytes

        entry[:list] << update
        entry[:bytes] += update.bytesize
      end
    end

    def load(room, doc) = @lock.synchronize { @updates.fetch([room, doc], { list: [] })[:list].dup }
  end

  # The store feed of each room: the ops after a cursor, for a join with `since`. The cursors
  # are `c<n>`. The first cursor of a room comes from the clock (in microseconds), so it is above
  # each cursor of an earlier process (R11). This log is in memory, for development and tests: a
  # Rails app uses `Dovetail::Rails::CacheFeedLog`.
  class MemoryFeedLog
    EMPTY = { seq: 0, base: 0, floor: 0, log: [].freeze, bytes: 0 }.freeze

    def initialize(history: 1000, history_bytes: 1024 * 1024, clock: -> { Time.now })
      @history = history
      @history_bytes = history_bytes
      @clock = clock
      @rooms = {}
      @highest = 0
      @lock = Mutex.new
    end

    # Adds ops, and gives the cursor after them.
    def append(room, ops)
      @lock.synchronize do
        entry = (@rooms[room] ||= EMPTY.merge(log: []))
        entry[:seq] = entry[:base] = entry[:floor] = [(@clock.call.to_r * 1_000_000).floor, @highest].max if entry[:seq].zero?
        ops.each do |op|
          bytes = JSON.generate(op).bytesize
          entry[:log] << [entry[:seq] += 1, op, bytes]
          entry[:bytes] += bytes
        end
        @highest = [@highest, entry[:seq]].max
        trim(entry)
        "c#{entry[:seq]}"
      end
    end

    def cursor(room) = @lock.synchronize { "c#{@rooms.fetch(room, EMPTY)[:seq]}" }

    # The entries `[seq, op]` after `seq`, or nil when the log does not have each of them (the
    # cursor is older than the log, or comes from another process). Then the join gets `reset`.
    def since(room, seq)
      @lock.synchronize do
        entry = @rooms.fetch(room, EMPTY)
        next nil if seq > entry[:seq]
        next nil unless seq >= entry[:floor] || (seq.zero? && entry[:floor] == entry[:base])

        entry[:log].select { |at, _| at > seq }.map { |at, op, _| [at, op] }
      end
    end

    # The rooms in the log.
    def size = @lock.synchronize { @rooms.size }

    private

    def trim(entry)
      while entry[:log].size > @history || (entry[:log].any? && entry[:bytes] > @history_bytes)
        seq, _, bytes = entry[:log].shift
        entry[:floor] = seq
        entry[:bytes] -= bytes
      end
    end
  end

  # The notifications of each user (ADR 0009), in memory, for development and tests. The
  # resources are JSON:API hashes with string keys. A Rails app uses
  # `Dovetail::Rails::RecordNotificationStore`. A read does not add a user.
  class MemoryNotificationStore
    FILTERS = {
      "all" => ->(n) { n["attributes"]["archivedAt"].nil? },
      "unread" => ->(n) { n["attributes"]["archivedAt"].nil? && n["attributes"]["readAt"].nil? },
      "archived" => ->(n) { !n["attributes"]["archivedAt"].nil? }
    }.freeze

    def initialize
      @users = {}
      @lock = Mutex.new
    end

    def add(user_id, notification) = @lock.synchronize { (@users[user_id] ||= []) << copy(notification) }

    # The users that have notifications.
    def users = @lock.synchronize { @users.size }

    def get(user_id, id)
      @lock.synchronize { (found = find(user_id, id)) && copy(found) }
    end

    # A page of notifications, the newest first: `{ data:, next: }`. `next` is the `before` of
    # the older page, or nil.
    def list(user_id, filter: "all", before: nil, limit: 20)
      limit = limit.to_i.clamp(1, 100)
      @lock.synchronize do
        items = of(user_id).reverse
        if before
          # The cursor can be a notification that left the filter, as one that is now read.
          at = items.index { |n| n["id"] == before }
          items = at ? items.drop(at + 1) : []
        end
        items = items.select(&FILTERS.fetch(filter))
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
        changed = of(user_id).select(&FILTERS["unread"])
        changed.each { |n| n["attributes"]["readAt"] = at }
        changed.map { |n| copy(n) }
      end
    end

    def unread_count(user_id) = @lock.synchronize { of(user_id).count(&FILTERS["unread"]) }

    private

    def of(user_id) = @users.fetch(user_id, [])
    def find(user_id, id) = of(user_id).find { |n| n["id"] == id }
    def copy(notification) = Marshal.load(Marshal.dump(notification))
  end
end
