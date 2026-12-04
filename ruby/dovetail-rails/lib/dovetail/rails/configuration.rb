# frozen_string_literal: true

module Dovetail
  module Rails
    # The options of the server of a Rails app. Each one is an option of `Dovetail::Server`.
    class Configuration
      OPTIONS = %i[authenticate authorize handle_write docs merge_updates notifications limits
                   awareness_timeout fanout feed_log on_error on_session_end allow_anonymous
                   validate_update authorize_awareness on_warning].freeze

      attr_accessor(*OPTIONS)

      def initialize
        # A broadcast goes through ActionCable, so it reaches the members in each process.
        @fanout = CableFanout.new
        # The cursors come from Rails.cache, so each process gives the same cursors.
        @feed_log = CacheFeedLog.new(::Rails.cache)
      end

      def to_h = OPTIONS.to_h { |name| [name, public_send(name)] }.compact
    end
  end
end
