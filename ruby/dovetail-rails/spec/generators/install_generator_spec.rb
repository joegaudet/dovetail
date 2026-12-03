# frozen_string_literal: true

require "generators/dovetail/install/install_generator"

RSpec.describe Dovetail::Generators::InstallGenerator do
  it "writes the initializer with the hooks, and the migration of the notifications" do
    dir = Dir.mktmpdir
    described_class.start(["--quiet"], destination_root: dir)
    initializer = File.read("#{dir}/config/initializers/dovetail.rb")
    expect(initializer).to include("Dovetail::Rails.configure", "config.authenticate", "config.authorize")
    files = Dir["#{dir}/db/migrate/*_create_dovetail_notifications.rb"]
    expect(files.size).to eq(1)
    expect(File.read(files.first)).to include("ActiveRecord::Migration[#{ActiveRecord::Migration.current_version}]")
  end
end
