# frozen_string_literal: true

module Dovetail
  module Rails
    # The members of a room through ActionCable: a session streams `dovetail:<room>`, and a
    # broadcast reaches each member in each process. The channel skips the frames of its own
    # session (`except`).
    class CableFanout
      def join(session, room) = session.sink.stream_room(room)
      def leave(session, room) = session.sink.stop_room(room)

      def deliver(room, message, except: nil)
        ActionCable.server.broadcast("dovetail:#{room}", { "frame" => Protocol.encode(message), "except" => except })
      end
    end
  end
end
