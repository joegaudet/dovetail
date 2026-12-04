# frozen_string_literal: true

require "dovetail"
require "rails"
require "action_cable"
require_relative "rails/configuration"
require_relative "rails/cache_feed_log"
require_relative "rails/cable_fanout"
require_relative "rails/model"
require_relative "rails/channel"

module Dovetail
  # Dovetail for Rails: an ActionCable channel that speaks the protocol (`Dovetail::Channel`),
  # the model macros `broadcasts_dovetail` and `notifies_dovetail`, the auth hooks and a
  # generator (`rails generate dovetail:install`).
  #
  #   Dovetail::Rails.configure do |config|
  #     config.authenticate = ->(token) { User.find_by_dovetail_token(token) } # nil for a blank token
  #     config.authorize = ->(user, room, action) { user.can?(action, room) }
  #   end
  module Rails
    autoload :RecordNotificationStore, "dovetail/rails/record_notification_store"
    autoload :NotificationRecord, "dovetail/rails/record_notification_store"

    class << self
      def config = @config ||= Configuration.new

      # Sets the hooks and the stores. Call it before the first connection.
      def configure
        raise "Dovetail::Rails: the server already started; configure it in an initializer" if @server

        yield config
      end

      # The server of this process. It starts on first use, with the configuration.
      def server = @server ||= Dovetail::Server.new(**config.to_h)

      # Notifies a user (a record with `id`, or an id) on the per-user room (ADR 0009).
      def notify(user, verb:, actor:, target:, **options)
        server.notify(user.respond_to?(:id) ? user.id.to_s : user.to_s, verb: verb, actor: actor, target: target, **options)
      end

      # A Rack app for the notification endpoints. Mount it in the routes:
      # `mount Dovetail::Rails.notifications_app, at: "/dovetail/notifications"`.
      def notifications_app = Dovetail::NotificationsApp.new(-> { server })

      # Forgets the server and the configuration. For tests.
      def reset!
        @server = nil
        @config = nil
      end
    end

    # Loads Dovetail into a Rails app.
    class Railtie < ::Rails::Railtie
      initializer "dovetail.model" do
        ActiveSupport.on_load(:active_record) { include Dovetail::Rails::Model }
      end
    end
  end
end
