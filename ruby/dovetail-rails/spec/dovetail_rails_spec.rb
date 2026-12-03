# frozen_string_literal: true

RSpec.describe Dovetail::Rails do
  it "has a Railtie, so a Rails app loads it" do
    expect(Dovetail::Rails::Railtie.superclass).to eq(Rails::Railtie)
  end
end
