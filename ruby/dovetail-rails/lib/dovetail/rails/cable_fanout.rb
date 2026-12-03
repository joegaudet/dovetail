# frozen_string_literal: true

module Dovetail
  module Rails
    # The members of a room through ActionCable: a session streams `dovetail:<room>`, and a
    # broadcast reaches each member in each process. The channel skips the frames of its own
    # session (`except`).
    class CableFanout
      # Calls the block when the stream of the room is live (ActionCable subscribes later).
      def join(session, room, &ready) = session.sink.stream_room(room, &ready)
      def leave(session, room) = session.sink.stop_room(room)

      def deliver(room, message, except: nil)
        ActionCable.server.broadcast("dovetail:#{room}", { "frame" => Protocol.encode(message), "except" => except })
      end
    end
  end
end
