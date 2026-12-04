# frozen_string_literal: true

require "json"

RSpec.describe Dovetail::Protocol do
  doc = { "data" => { "type" => "note", "id" => "1", "attributes" => { "title" => "Plan" } } }
  client = [
    { "type" => "hello", "versions" => [1], "token" => "t", "client" => { "name" => "d", "version" => "1" } },
    { "type" => "join", "id" => "r1", "room" => "note:1", "since" => "c9" },
    { "type" => "leave", "id" => "r3", "room" => "note:1" },
    { "type" => "write", "id" => "r4", "room" => "note:1", "op" => { "op" => "upsert", "document" => doc } },
    { "type" => "write", "id" => "r5", "room" => "n", "op" => { "op" => "delete", "ref" => { "type" => "note", "id" => "1" } } },
    { "type" => "doc-update", "room" => "note:1", "doc" => "body", "update" => "AAEC" },
    { "type" => "doc-sync", "room" => "note:1", "doc" => "body", "step" => 1, "stateVector" => "" },
    { "type" => "awareness", "room" => "note:1", "state" => nil },
    { "type" => "ping", "id" => "p1" }
  ]

  def failure(frame, **options)
    result = described_class.parse(frame, **options)
    raise "the message was accepted" if result.ok?

    result.error
  end

  it "accepts each client message, as text and as a hash" do
    client.each do |message|
      expect(described_class.parse(JSON.generate(message), from: :client).message).to eq(message)
      expect(described_class.parse(message, from: :client)).to be_ok
    end
  end

  it "accepts server messages from the server only" do
    welcome = { "type" => "welcome", "version" => 1, "session" => "s1" }
    expect(described_class.parse(welcome, from: :server)).to be_ok
    expect(failure(welcome, from: :client)).to include(code: "invalid-message", path: "type")
  end

  it "names the path of the first wrong field, as @dovetail-ts/protocol does" do
    expect(failure('{"type":"join","id":"r1"}')[:path]).to eq("room")
    expect(failure({ "type" => "hello", "versions" => [1, "two"] })[:path]).to eq("versions[1]")
    bad = { "type" => "write", "id" => "r", "room" => "a", "op" => { "op" => "upsert", "document" => { "data" => [{ "type" => "n", "id" => "1" }, { "type" => "n" }] } } }
    expect(failure(bad)[:path]).to eq("op.document.data[1].id")
    expect(failure({ "type" => "doc-update", "room" => "a", "doc" => "d", "update" => "%%%" })[:path]).to eq("update")
    expect(failure({ "type" => "doc-sync", "room" => "a", "doc" => "d", "step" => 3 })[:path]).to eq("step")
  end

  it "accepts a partial notification only in a client write to a per-user room" do
    partial = { "type" => "notification", "id" => "n1", "attributes" => { "readAt" => "2026-12-03T10:00:00Z" } }
    write = ->(room, data) { { "type" => "write", "id" => "w1", "room" => room, "op" => { "op" => "upsert", "document" => { "data" => data } } } }
    expect(described_class.parse(write.call("user:u1", partial), from: :client)).to be_ok
    expect(described_class.parse(write.call("user:u1", { "type" => "notification", "id" => "n1" }), from: :client)).to be_ok
    expect(failure(write.call("note:1", partial), from: :client)[:path]).to eq("op.document.data.attributes.verb")
    bad = partial.merge("attributes" => { "readAt" => "yesterday" })
    expect(failure(write.call("user:u1", bad), from: :client)[:path]).to eq("op.document.data.attributes.readAt")
    feed = { "type" => "feed", "room" => "user:u1", "cursor" => "c1", "ops" => [{ "op" => "upsert", "document" => { "data" => partial } }] }
    expect(failure(feed, from: :server)[:path]).to eq("ops[0].document.data.attributes.verb")
  end

  it "accepts an ack with reset, and refuses a reset that is not a boolean" do
    expect(described_class.parse({ "type" => "ack", "ref" => "j1", "cursor" => "c3", "reset" => true }, from: :server)).to be_ok
    expect(failure({ "type" => "ack", "ref" => "j1", "reset" => "yes" }, from: :server)[:path]).to eq("reset")
  end

  it "refuses text that is not JSON, and JSON that is not an object" do
    expect(failure("{nope")).to include(code: "invalid-message", path: "")
    expect(failure("[1]")[:path]).to eq("")
  end

  it "applies the limits with the code too-large" do
    expect(failure("x" * 40, limits: { max_message_bytes: 10 })[:code]).to eq("too-large")
    expect(failure({ "type" => "join", "id" => "r" * 300, "room" => "a" })).to include(code: "too-large", path: "id")
    deep = { "type" => "awareness", "room" => "a", "state" => {} }
    inner = deep["state"]
    40.times { inner = (inner["x"] = {}) }
    expect(failure(deep)[:code]).to eq("too-large")
    expect(failure("#{'[' * 200}#{']' * 200}")[:code]).to eq("too-large")
  end

  it "checks the fields of a notification resource" do
    n = { "type" => "notification", "id" => "n1",
          "attributes" => { "verb" => "commented", "createdAt" => "yesterday", "readAt" => nil, "seenAt" => nil },
          "relationships" => { "actor" => { "data" => { "type" => "user", "id" => "u1" } },
                               "target" => { "data" => { "type" => "note", "id" => "1" } } } }
    write = { "type" => "write", "id" => "w", "room" => "user:u1", "op" => { "op" => "upsert", "document" => { "data" => n } } }
    expect(failure(write)[:path]).to eq("op.document.data.attributes.createdAt")
    n["attributes"]["createdAt"] = "2026-12-03T10:00:00.000Z"
    expect(described_class.parse(write)).to be_ok
  end

  it "negotiates the highest common version" do
    expect(described_class.negotiate_version([1, 2], [1])).to eq(1)
    expect(described_class.negotiate_version([9], [1])).to be_nil
  end

  it "names the per-user room" do
    expect(described_class.user_room("u1")).to eq("user:u1")
    expect(described_class.user_room?("user:u1")).to be(true)
    expect(described_class.user_room?("user:")).to be(false)
  end

  it "never raises, also on a string that is not valid UTF-8 (S11)" do
    bad = "\xff\xfe".b.force_encoding("UTF-8")
    update = { "type" => "doc-update", "room" => "a", "doc" => "d", "update" => bad }
    expect(failure(update)).to include(code: "invalid-message", path: "update")
    expect(failure(JSON.generate(update.merge("update" => "AA==")).sub("AA==", bad))[:code]).to eq("invalid-message")
    expect(failure({ "type" => "join", "id" => bad, "room" => "a" })[:path]).to eq("id")
    expect(failure({ "type" => "awareness", "room" => "a", "state" => { "x" => bad } })[:path]).to eq("state.x")
  end

  # The parity cases of @dovetail-ts/protocol (packages/protocol/tests/parity.json) (S12).
  JSON.parse(File.read(File.expand_path("../../../../packages/protocol/tests/parity.json", __dir__))).each do |c|
    it "parity: #{c['name']}" do
      limits = (c["limits"] || {}).to_h { |key, value| [key.gsub(/([A-Z])/) { "_#{::Regexp.last_match(1).downcase}" }.to_sym, value] }
      [c["message"], JSON.generate(c["message"])].each do |input|
        result = described_class.parse(input, from: c["from"].to_sym, limits: limits)
        if c["ok"]
          expect(result.error).to be_nil
        else
          expect(result.error).to include(code: c["code"], path: c["path"])
        end
      end
    end
  end

  it "has the error codes of @dovetail-ts/protocol" do
    source = File.read(File.expand_path("../../../../packages/protocol/src/messages.ts", __dir__))
    described_class::ERROR_CODES.each { |code| expect(source).to include("'#{code}'") }
  end
end
