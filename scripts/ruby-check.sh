#!/bin/sh
# The Ruby gate: the specs of each gem. `pnpm test:ruby` and `pnpm gate` run this file. It needs
# `bundle install` in each gem directory first.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
for gem in dovetail dovetail-rails; do
  echo "== ruby/$gem"
  (cd "$root/ruby/$gem" && bundle exec rspec)
done
