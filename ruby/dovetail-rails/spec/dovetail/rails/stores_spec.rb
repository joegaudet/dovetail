# frozen_string_literal: true

RSpec.describe Dovetail::Rails::RecordNotificationStore do
  before { Dovetail::Rails::NotificationRecord.delete_all }

  def make(id, at)
    { "type" => "notification", "id" => id,
      "attributes" => { "verb" => "v", "createdAt" => at, "readAt" => nil, "seenAt" => nil, "archivedAt" => nil },
      "relationships" => { "actor" => { "data" => { "type" => "user", "id" => "u" } },
                           "target" => { "data" => { "type" => "note", "id" => "1" } } } }
  end

  it "lists the newest first, in pages, for one user" do
    store = described_class.new
    (1..5).each { |i| store.add("u1", make("n#{i}", "2026-12-03T10:00:0#{i}Z")) }
    store.add("u2", make("other", "2026-12-03T10:00:09Z"))
    first = store.list("u1", limit: 2)
    expect(first[:data].map { |n| n["id"] }).to eq(%w[n5 n4])
    second = store.list("u1", limit: 2, before: first[:next])
    expect(second[:data].map { |n| n["id"] }).to eq(%w[n3 n2])
    expect(store.list("u1", limit: 2, before: second[:next])).to include(next: nil)
  end

  it "gives the next page also when the cursor notification left the filter" do
    store = described_class.new
    (1..4).each { |i| store.add("u1", make("n#{i}", "2026-12-03T10:00:0#{i}Z")) }
    expect(store.list("u1", filter: "unread", limit: 2)[:next]).to eq("n3")
    store.update("u1", "n3", "readAt" => "2026-12-03T11:00:00Z")
    page = store.list("u1", filter: "unread", limit: 2, before: "n3")
    expect(page[:data].map { |n| n["id"] }).to eq(%w[n2 n1])
  end

  it "changes the read and archived times, filters and counts" do
    store = described_class.new
    store.add("u1", make("n1", "2026-12-03T10:00:01Z"))
    store.add("u1", make("n2", "2026-12-03T10:00:02Z"))
    store.add("u1", make("n3", "2026-12-03T10:00:03Z"))
    expect(store.update("u1", "n1", "readAt" => "2026-12-03T11:00:00Z", "verb" => "x")["attributes"])
      .to include("readAt" => "2026-12-03T11:00:00Z", "verb" => "v")
    store.update("u1", "n2", "archivedAt" => "2026-12-03T11:00:00Z")
    expect(store.list("u1", filter: "unread")[:data].map { |n| n["id"] }).to eq(%w[n3])
    expect(store.list("u1", filter: "archived")[:data].map { |n| n["id"] }).to eq(%w[n2])
    expect(store.unread_count("u1")).to eq(1)
    expect(store.mark_all_read("u1", "2026-12-03T12:00:00Z").map { |n| n["id"] }).to eq(%w[n3])
    expect(store.unread_count("u1")).to eq(0)
    expect(store.update("u2", "n1", "readAt" => nil)).to be_nil
    expect(store.get("u1", "n1")["id"]).to eq("n1")
  end
end

RSpec.describe Dovetail::Rails::CacheFeedLog do
  it "gives cursors in order and the ops after a cursor, also from a second log on the same cache" do
    cache = ActiveSupport::Cache::MemoryStore.new
    one = described_class.new(cache, clock: -> { Time.at(0) })
    two = described_class.new(cache, clock: -> { Time.at(0) })
    expect(one.cursor("r")).to eq("c0")
    expect(one.append("r", [{ "op" => "a" }])).to eq("c1")
    expect(two.append("r", [{ "op" => "b" }, { "op" => "c" }])).to eq("c3")
    expect(one.cursor("r")).to eq("c3")
    expect(one.since("r", 1)).to eq([[2, { "op" => "b" }], [3, { "op" => "c" }]])
  end

  it "keeps only the last ops of the history, and gives nil for a cursor before them" do
    log = described_class.new(ActiveSupport::Cache::MemoryStore.new, history: 2, clock: -> { Time.at(0) })
    log.append("r", [{ "op" => "a" }, { "op" => "b" }, { "op" => "c" }])
    expect(log.since("r", 1).map(&:first)).to eq([2, 3])
    expect(log.since("r", 0)).to be_nil
  end
end

RSpec.describe Dovetail::Rails::CableFanout do
  it "broadcasts each frame on the stream of the room, with the session to skip" do
    allow(ActionCable.server).to receive(:broadcast)
    described_class.new.deliver("note:1", { "type" => "pong", "ref" => "p" }, except: "s-1")
    expect(ActionCable.server).to have_received(:broadcast)
      .with("dovetail:note:1", { "frame" => '{"type":"pong","ref":"p"}', "except" => "s-1" })
  end
end

RSpec.describe Dovetail::Rails::CacheFeedLog do
  let(:cache) { ActiveSupport::Cache::MemoryStore.new }

  it "starts the cursors at the clock, replays after a cursor, and gives nil when it cannot" do
    log = described_class.new(cache, history: 2, clock: -> { Time.at(0.005) })
    expect(log.since("n", 3)).to be_nil
    expect(log.since("n", 0)).to eq([])
    expect(log.append("n", [{ "a" => 1 }, { "a" => 2 }, { "a" => 3 }])).to eq("c5003")
    expect(log.cursor("n")).to eq("c5003")
    expect(log.since("n", 5001)).to eq([[5002, { "a" => 2 }], [5003, { "a" => 3 }]])
    expect(log.since("n", 5000)).to be_nil
    expect(log.since("n", 0)).to be_nil
    expect(log.since("n", 9999)).to be_nil
    cache.delete("dovetail:feed:n:5003")
    expect(log.since("n", 5001)).to be_nil
  end

  it "starts after the cursors of a cleared cache" do
    described_class.new(cache, clock: -> { Time.at(0.005) }).append("n", [{}])
    cache.clear
    log = described_class.new(cache, clock: -> { Time.at(0.006) })
    expect(log.append("n", [{}])).to eq("c6001")
    expect(log.since("n", 5001)).to be_nil
  end
end
