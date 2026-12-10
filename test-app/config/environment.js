'use strict'

module.exports = function (environment) {
  const ENV = {
    modulePrefix: 'test-app',
    environment,
    // `pnpm demo:build` builds the demo for ember-workbench.dev/dovetail/demo/.
    rootURL: process.env.DOVETAIL_DEMO ? '/dovetail/demo/' : '/',
    // Pages has no SPA fallback, so the demo uses hash URLs.
    locationType: process.env.DOVETAIL_DEMO ? 'hash' : 'history',
    EmberENV: {
      EXTEND_PROTOTYPES: false,
      FEATURES: {},
    },

    APP: {},
  }

  if (environment === 'test') {
    ENV.locationType = 'none'
    ENV.APP.LOG_ACTIVE_GENERATION = false
    ENV.APP.LOG_VIEW_LOOKUPS = false
    ENV.APP.rootElement = '#ember-testing'
    ENV.APP.autoboot = false
  }

  return ENV
}
