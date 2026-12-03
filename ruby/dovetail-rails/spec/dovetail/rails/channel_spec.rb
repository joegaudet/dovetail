# frozen_string_literal: true

require "action_cable/channel/test_case"

RSpec.describe Dovetail::Channel do
  def subscribe
    connection = ActionCable::Channel::ConnectionStub.new
    channel = described_class.new(connection, "{}", {})
    channel.singleton_class.include(ActionCable::Channel::ChannelStub)
    channel.subscribe_to_channel
    [channel, connection]
  end

  def frames(connection) = connection.transmissions.filter_map { |t| t["message"] && JSON.parse(t["message"]["frame"]) }

  before { Dovetail::Rails.reset! }

  it "speaks the protocol in the string field `frame`, and streams each joined room" do
    channel, connection = subscribe
    channel.receive({ "frame" => '{"type":"hello","versions":[1]}' })
    channel.receive({ "frame" => '{"type":"join","id":"j1","room":"note:1"}' })
    expect(frames(connection).map { |f| f["type"] }).to eq(%w[welcome ack])
    expect(channel.streams).to eq(["dovetail:note:1"])
  end

  it "has `receive` as its only action, so a client cannot call the callbacks or the sink" do
    expect(described_class.action_methods).to eq(Set["receive"])
  end

  it "answers data with no frame string with an invalid-message error" do
    channel, connection = subscribe
    channel.receive({ "frame" => { "type" => "hello" } })
    expect(frames(connection).last).to include("type" => "error", "code" => "invalid-message")
  end
end
