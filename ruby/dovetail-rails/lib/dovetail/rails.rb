# frozen_string_literal: true

require "dovetail"
require "rails"

module Dovetail
  # Dovetail for Rails. Milestone M5 adds the ActionCable channel, the model concern, the
  # authorize hook and the generator.
  module Rails
    # Loads Dovetail into a Rails app.
    class Railtie < ::Rails::Railtie
    end
  end
end
