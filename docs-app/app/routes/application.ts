import Route from '@ember/routing/route'
import { service } from '@ember/service'
import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import { setupKolay } from 'kolay/setup'
import type RouterService from '@ember/routing/router-service'
import type { Manifest } from 'kolay'
import { highlighter, LANG_ALIAS, THEMES } from '../highlight.ts'
import { routeLinks } from '../links.ts'

export default class ApplicationRoute extends Route {
  @service declare router: RouterService

  constructor(...args: ConstructorParameters<typeof Route>) {
    super(...args)
    routeLinks(this, this.router)
  }

  async model(): Promise<{ manifest: Manifest }> {
    const shiki = await highlighter()

    const manifest = await setupKolay(this, {
      rehypePlugins: [
        [
          rehypeShikiFromHighlighter,
          shiki,
          { themes: THEMES, defaultColor: 'light-dark()', langAlias: LANG_ALIAS },
        ],
      ],
    })

    return { manifest }
  }
}
