# 0008: Release with oss-release and the workbench CLI

Status: accepted (2026-12-03)

## Decision

npm packages use the scope `@dovetail-ts`. The gems are `dovetail` and `dovetail-rails` in
`ruby/<gem>/<gem>.gemspec`. `release.sh` from the `oss-release` skill publishes both. The
`workbench` CLI gets gem support (plan M10), so `workbench status` and `workbench release`
see the gems.
