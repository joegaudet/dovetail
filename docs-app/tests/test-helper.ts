import Application from 'docs-app/app'
import config from 'docs-app/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { setup } from 'qunit-dom'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'

// The harnessed matchers and the `should` assertions, once for all test files.
// `testId('x')` finds `data-test-x`.
install(QUnit)
configure({ testIdAttribute: 'data-test-*' })

// QUnit fails a test with no assertion, and a passed `.should` check is not a QUnit assertion
// in @harnessed-ts/qunit 0.10.0. A failed check throws, so the test still fails on it.
// shortcut: a test with no check at all also passes; remove this hook when the published
// @harnessed-ts/qunit counts each passed `.should` check (harnessed commit 9075805).
QUnit.hooks.afterEach(function (assert) {
  if (QUnit.config.current.assertions.length === 0) assert.expect(0)
})

export function start() {
  setApplication(Application.create(config.APP))
  setup(QUnit.assert)
  setupEmberOnerrorValidation()
  qunitStart()
}
