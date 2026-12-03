# frozen_string_literal: true

module Dovetail
  module Rails
    # The store feed of each room in a Rails cache, so the web processes and the cable processes
    # give the same cursors. The cache must have an atomic `increment` (Redis, Memcache, Solid
    # Cache). The cursors are `c<n>`.
    class CacheFeedLog
      def initialize(cache, history: 1000, expires_in: 86_400)
        @cache = cache
        @history = history
        @expires_in = expires_in
      end

      # Adds ops, and gives the cursor after them.
      def append(room, ops)
        seq = 0
        ops.each do |op|
          seq = @cache.increment(key(room, "seq"), 1)
          @cache.write(key(room, seq), op, expires_in: @expires_in)
        end
        "c#{seq}"
      end

      def cursor(room) = "c#{last(room)}"

      # The entries `[seq, op]` after `seq`, at most `history` of them.
      def since(room, seq)
        upto = last(room)
        from = [seq + 1, upto - @history + 1].max
        return [] if from > upto

        keys = (from..upto).to_h { |at| [key(room, at), at] }
        @cache.read_multi(*keys.keys).map { |name, op| [keys[name], op] }.sort_by(&:first)
      end

      private

      def last(room) = @cache.read(key(room, "seq"), raw: true).to_i
      def key(room, part) = "dovetail:feed:#{room}:#{part}"
    end
  end
end
