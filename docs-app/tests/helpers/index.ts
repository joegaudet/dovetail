import {
  setupApplicationTest as upstreamSetupApplicationTest,
  setupRenderingTest as upstreamSetupRenderingTest,
  setupTest as upstreamSetupTest,
  type SetupTestOptions,
} from 'ember-qunit'

/**
 * The tests audit the light colours, as CI does: a local browser can follow the dark appearance
 * of the system. `.light` on `<html>` sets the colour scheme of the guide (app.css).
 */
function lightScheme(hooks: NestedHooks) {
  hooks.beforeEach(() => document.documentElement.classList.add('light'))
  hooks.afterEach(() => document.documentElement.classList.remove('light'))
}

function setupApplicationTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupApplicationTest(hooks, options)
  lightScheme(hooks)
}

function setupRenderingTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupRenderingTest(hooks, options)
  lightScheme(hooks)
}

function setupTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupTest(hooks, options)
}

export { setupApplicationTest, setupRenderingTest, setupTest }
