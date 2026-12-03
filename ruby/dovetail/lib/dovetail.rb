# frozen_string_literal: true

require_relative "dovetail/version"
require_relative "dovetail/protocol"

# Real-time and offline sync. See https://joegaudet.com/dovetail/.
module Dovetail
  # The newest version of the wire protocol (docs/protocol.md) that this gem speaks.
  PROTOCOL_VERSION = 1
end
