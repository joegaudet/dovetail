# frozen_string_literal: true

module Dovetail
  # The ActionCable channel of Dovetail. Each frame of the protocol is the string field `frame`
  # of the cable data, both ways (ADR 0011). `receive` is its only action.
  #
  # ActionCable runs the actions of a connection on a worker pool, so two frames can run in a
  # different order. Set `config.action_cable.worker_pool_size = 1` when the order matters.
  class Channel < ActionCable::Channel::Base
    # The wire of the session. It is not the channel, because each public method of a channel
    # is an action that a client can call.
    class Sink
      def initialize(channel) = @channel = channel
      def send_text(text) = @channel.__send__(:transmit, { "frame" => text })
      def close(_code, _reason) = @channel.__send__(:stop_all_streams)
      def stream_room(room) = @channel.__send__(:dovetail_stream, room)
      def stop_room(room) = @channel.__send__(:stop_stream_from, "dovetail:#{room}")
    end

    periodically every: 5 do
      Dovetail::Rails.server.sweep_awareness
    end

    def receive(data)
      frame = data.is_a?(Hash) ? data["frame"] : nil
      @session.receive(frame.is_a?(String) ? frame : "")
    end

    # The callbacks are private: each public method of a channel is an action of the client.
    private

    def subscribed
      @session = Dovetail::Rails.server.connect(Sink.new(self))
    end

    def unsubscribed
      @session&.closed
    end

    def dovetail_stream(room)
      stream_from("dovetail:#{room}", coder: ActiveSupport::JSON) do |message|
        transmit({ "frame" => message["frame"] }) unless message["except"] == @session.id
      end
    end
  end
end
