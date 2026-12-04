// The entry of the stories page. It is outside app/, so the app does not load it.
import compatModules from '@embroider/virtual/compat-modules'
import { startJig } from '@jig-ts/ember'
import App from 'test-app/app'
import config from 'test-app/config/environment'
import { allStories } from './stories.ts'

// The Jig theme tool sets `data-theme` on <html>. Joinery puts its dark tokens on `.dark`.
const root = document.documentElement
new MutationObserver(() => root.classList.toggle('dark', root.dataset['theme'] === 'dark')).observe(
  root,
  { attributes: true, attributeFilter: ['data-theme'] },
)

void startJig({
  App,
  config,
  modules: compatModules,
  title: 'Dovetail',
  themes: ['light', 'dark'],
  stories: allStories,
})
