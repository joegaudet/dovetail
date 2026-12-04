import EmberRouter from '@embroider/router'
import config from 'test-app/config/environment'

export default class Router extends EmberRouter {
  location = config.locationType
  rootURL = config.rootURL
}

Router.map(function () {
  // The live demo of the marketing page (M9). The site loads it in an iframe at demo/#/demo.
  this.route('demo')
})
