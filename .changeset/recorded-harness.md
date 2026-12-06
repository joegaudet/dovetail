---
'@dovetail-ts/test-support': minor
'@dovetail-ts/skills': patch
---

Add `RecordedHarness` to `@dovetail-ts/test-support`. It gives a `should` check to a value that is not on the page, for example the warnings of a server: `await RecordedHarness.of(ember(), () => warnings).value().should.deep.equal([])`. Harnessed 0.11 gives `should` only to the methods of a harness, so a check of such a value needs a harness. With `retryAssertions` on, the check reads the value again on each try.

The `dovetail-testing` skill of `@dovetail-ts/skills` lists `RecordedHarness`.
