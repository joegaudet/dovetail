# frozen_string_literal: true

require "rails/generators"
require "rails/generators/active_record"

module Dovetail
  module Generators
    # `rails generate dovetail:install` writes the initializer with the hooks, and the migration
    # of the notifications table.
    class InstallGenerator < ::Rails::Generators::Base
      include ::Rails::Generators::Migration

      source_root File.expand_path("templates", __dir__)

      def self.next_migration_number(dirname) = ::ActiveRecord::Generators::Base.next_migration_number(dirname)

      def create_initializer
        template "initializer.rb.tt", "config/initializers/dovetail.rb"
      end

      def create_migration_file
        migration_template "create_dovetail_notifications.rb.tt", "db/migrate/create_dovetail_notifications.rb"
      end
    end
  end
end
