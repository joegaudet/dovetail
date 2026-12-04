// The live demo of the marketing page: two users, each with an own client, on one in-page
// server. The tests use each pane through the UI: the Dovetail harnesses in the scope of that
// pane, and `DemoPaneHarness` for its offline switch and its comment form.
import { module, test } from 'qunit'
import { setupApplicationTest, setupRenderingTest } from 'ember-qunit'
import { render, visit } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  AvatarStackHarness,
  ConnectionBadgeHarness,
  DemoPaneHarness,
  EditorHarness,
  InboxButtonHarness,
  LiveCursorsHarness,
  SyncStatusHarness,
  ToastBridgeHarness,
} from '@dovetail-ts/test-support'
import TwoPanes from 'test-app/demo/two-panes'
import { createDemo } from 'test-app/demo/model'
import type { Demo } from 'test-app/demo/model'
import { setupRetries } from '../ember/world.ts'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

let runs = 0

// The test page has its own <main>, so the route audit reads the demo, not the whole document.
const DEMO = '#ember-testing .demo'

/** The harnesses of one pane: each one finds its component only in that pane. */
function pane(name: 'ana' | 'ben') {
  const scope = [testId(`demo-pane-${name}`)]
  return {
    controls: DemoPaneHarness.at(ember(), testId(`demo-pane-${name}`)),
    editor: new EditorHarness(ember(), scope),
    badge: new ConnectionBadgeHarness(ember(), scope),
    sync: new SyncStatusHarness(ember(), scope),
    avatars: new AvatarStackHarness(ember(), scope),
    cursors: new LiveCursorsHarness(ember(), scope),
    inbox: new InboxButtonHarness(ember(), scope),
  }
}

/** Waits until the CSS transitions end, so axe reads the final colors of the theme. */
async function transitionsDone() {
  await new Promise(resolve => requestAnimationFrame(resolve))
  const transitions = document.getAnimations().filter(a => a instanceof CSSTransition)
  await Promise.all(transitions.map(transition => transition.finished.catch(() => undefined)))
}

module('Demo | the two panes of the marketing page', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)
  let demo: Demo | undefined

  hooks.beforeEach(function () {
    demo = createDemo({ dbPrefix: `dovetail-demo-test-${Date.now()}-${++runs}` })
  })
  hooks.afterEach(async function () {
    await demo?.destroy()
    demo = undefined
  })

  async function start() {
    const model = demo!
    await render(<template><TwoPanes @demo={{model}} /></template>)
    await model.ready
    return { model, ana: pane('ana'), ben: pane('ben') }
  }

  test('the two panes co-edit one note, with carets, avatars and pointers', async function () {
    const { ana, ben } = await start()
    await ana.badge.state.should.equal('online')
    await ben.badge.state.should.equal('online')
    await ana.editor.type('Hello from Ana')
    await ben.editor.content.should.contain('Hello from Ana')
    await ben.editor.carets.should.deep.equal(['Ana'])
    await ana.sync.state.should.equal('saved')
    await ben.avatars.names.should.contain('Ana')
    await ana.cursors.pointIn()
    await ben.cursors.cursorNames.should.deep.equal(['Ana'])
  })

  test('an offline pane queues its edits and its comment, then replays them', async function () {
    const { ana, ben } = await start()
    await ben.badge.state.should.equal('online')
    await ben.controls.goOffline()
    await ben.controls.isOffline.should.equal(true)
    await ben.badge.state.should.equal('offline')
    await ana.badge.state.should.equal('online')
    await ben.editor.type('Ben wrote this offline')
    await ben.controls.comment('Looks good to me')
    await ben.badge.queued.should.equal(1)
    await ben.badge.text.should.equal('Offline · 1 queued')
    await ben.sync.state.should.equal('offline')
    await ana.inbox.unread.should.equal('0')

    await ben.controls.goOnline()
    await ben.controls.isOffline.should.equal(false)
    await ben.badge.state.should.equal('online')
    await ben.badge.queued.should.equal(0)
    await ana.editor.content.should.contain('Ben wrote this offline')
    await ana.inbox.unread.should.equal('1')
  })

  test('a comment in one pane shows a toast and an unread count in the other', async function () {
    const { ana, ben } = await start()
    await ana.badge.state.should.equal('online')
    await ben.inbox.unread.should.equal('0')
    await ana.controls.comment('Can you check the intro?')
    await ben.inbox.unread.should.equal('1')
    await ben.inbox.label.should.equal('Inbox, 1 unread')
    await ana.inbox.unread.should.equal('0')
    await new ToastBridgeHarness(ember()).toasts.should.deep.equal([
      'Ana commented: Can you check the intro?',
    ])
  })

  test('a second demo with the same database prefix connects, as in a second tab', async function () {
    // The first demo holds its databases open, as a first tab does.
    const { model: first, ben } = await start()
    await ben.badge.state.should.equal('online')
    await ben.controls.goOffline()
    await ben.controls.comment('Still queues')
    await ben.badge.queued.should.equal(1)
    const second = createDemo({ dbPrefix: first.dbPrefix })
    try {
      await render(<template><TwoPanes @demo={{second}} /></template>)
      await pane('ana').badge.state.should.equal('online')
      await pane('ben').badge.state.should.equal('online')
      await render(<template><TwoPanes @demo={{first}} /></template>)
      await pane('ben').badge.queued.should.equal(1)
    } finally {
      await second.destroy()
    }
  })

  test('the demo server has an authorize hook, so it writes no warning', async function () {
    const warnings: string[] = []
    const checked = createDemo({
      dbPrefix: `${demo!.dbPrefix}-warn`,
      onWarning: message => warnings.push(message),
    })
    try {
      await checked.ready
      // A plain value: the pattern of the service tests, as no harness reads it.
      if (warnings.length > 0) throw new Error(`The demo server warned: ${warnings.join(' ')}`)
    } finally {
      await checked.destroy()
    }
  })

  test('passes axe in the light and the dark theme', async function () {
    const { ana } = await start()
    await ana.badge.state.should.equal('online')
    await a11yAuditChecked()
    const root = document.documentElement
    root.classList.add('dark')
    try {
      await transitionsDone()
      await a11yAuditChecked()
    } finally {
      root.classList.remove('dark')
    }
  })
})

module('Demo | the demo route', function (hooks) {
  setupApplicationTest(hooks)
  setupRetries(hooks)

  test('the route makes the demo, and both panes connect', async function () {
    await visit('/demo')
    await pane('ana').badge.state.should.equal('online')
    await pane('ben').badge.state.should.equal('online')
    // Leave the route, so that it stops the demo and deletes its databases.
    await visit('/')
  })

  test('the route passes axe in the light and the dark theme, with each state on screen', async function () {
    await visit('/demo')
    const ana = pane('ana')
    const ben = pane('ben')
    await ben.badge.state.should.equal('online')
    await ana.controls.comment('Can you check the intro?')
    await ben.inbox.unread.should.equal('1')
    await ben.controls.goOffline()
    await ben.badge.state.should.equal('offline')
    await ben.controls.comment('Later today')
    await ben.badge.text.should.equal('Offline · 1 queued')
    await ben.sync.text.should.equal('Offline: 1 change waits')
    await ana.badge.state.should.equal('online')
    await a11yAuditChecked(DEMO)
    const root = document.documentElement
    const dark = root.classList.contains('dark')
    root.classList.toggle('dark', !dark)
    try {
      await transitionsDone()
      await a11yAuditChecked(DEMO)
    } finally {
      root.classList.toggle('dark', dark)
    }
    await visit('/')
  })
})
