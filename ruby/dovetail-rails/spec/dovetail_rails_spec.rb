# frozen_string_literal: true

RSpec.describe Dovetail::Rails do
  it "has a Railtie, so a Rails app loads it" do
    expect(Dovetail::Rails::Railtie.superclass).to eq(Rails::Railtie)
  end

  it "makes one server from the configuration" do
    hook = ->(_user, room, _action) { room != "secret" }
    described_class.configure { |c| c.authorize = hook }
    expect(described_class.server).to be_a(Dovetail::Server)
    expect(described_class.server).to be(described_class.server)
  end

  it "refuses a change of the configuration after the server starts" do
    described_class.server
    expect { described_class.configure { |c| c.authorize = nil } }.to raise_error(/already started/)
  end

  it "keeps the feed in Rails.cache by default, so each process has the same cursors" do
    described_class.reset!
    expect(described_class.config.feed_log).to be_a(Dovetail::Rails::CacheFeedLog)
  end
end
