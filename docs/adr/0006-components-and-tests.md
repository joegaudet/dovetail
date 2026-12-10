# 0006: Joinery components with Harnessed tests

Status: accepted (2026-12-03)

## Decision

All Dovetail components use Joinery components and tokens. Each component has a harness on
`ComponentHarness` in `@dovetail-ts/test-support`. All tests, guide samples and demo tests
use these harnesses and `@harnessed-ts/should` matchers. Each component has Jig stories at
`ember-workbench.dev/dovetail/stories/`, and the Jig homepage links to them.

## Consequences

A component is not done until its harness, its should-based tests and its stories exist.
