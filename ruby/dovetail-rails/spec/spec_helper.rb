# frozen_string_literal: true

require "tmpdir"
require_relative "support/app"

RSpec.configure do |config|
  config.disable_monkey_patching!
  config.expect_with(:rspec) { |c| c.syntax = :expect }
  # Each spec gets a new server, with the members of each room in this process.
  config.before do
    Dovetail::Rails.reset!
    Dovetail::Rails.configure { |c| c.fanout = Dovetail::LocalFanout.new }
  end
end
