# frozen_string_literal: true

RSpec.describe Dovetail do
  it "speaks the protocol version of @dovetail-ts/protocol" do
    source = File.read(File.expand_path("../../../packages/protocol/src/version.ts", __dir__))
    expect(source).to include("export const PROTOCOL_VERSION = #{described_class::PROTOCOL_VERSION}\n")
  end
end
