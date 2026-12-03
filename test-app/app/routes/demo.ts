import Route from '@ember/routing/route'
import { createDemo } from 'test-app/demo/model'
import type { Demo } from 'test-app/demo/model'

/**
 * The live demo. The route makes the demo (not a component in its render), because the state of
 * a connection is tracked. The demo takes the theme of the marketing page that frames it, or
 * else the color scheme of the system. The marketing page sets the `.dark` class of the frame
 * again when its theme changes.
 */
export default class DemoRoute extends Route {
  #demo: Demo | undefined

  model(): Demo {
    this.#demo ??= createDemo()
    return this.#demo
  }

  activate(): void {
    let dark = window.matchMedia('(prefers-color-scheme: dark)').matches
    try {
      if (window.parent !== window) {
        dark = window.parent.document.documentElement.classList.contains('dark')
      }
    } catch {
      // A page of another origin frames the demo: keep the scheme of the system.
    }
    document.documentElement.classList.toggle('dark', dark)
  }

  deactivate(): void {
    void this.#demo?.destroy()
    this.#demo = undefined
  }
}
