// <Dovetail::Presence>: it yields the live presence of a room from the `dovetail` service. The
// story configures the service on an in-page server, and a second user (Ben) joins the room on
// an own connection, so the avatar stack shows two users.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import { Connection, PresenceRoom } from '@dovetail-ts/core'
import { AvatarStack, Presence } from '@dovetail-ts/ember'
import type { DovetailService } from '@dovetail-ts/ember'
import { inPageServer } from '@dovetail-ts/server/browser'
import { ana, ben } from './fixtures.ts'
import Surface from './surface.gts'

const ROOM = 'board:1'
let page: ReturnType<typeof inPageServer> | undefined

/**
 * One in-page server for each visit of the page, with Ben in the room. The state of a connection
 * is tracked, so call it after the render, not in a constructor.
 */
function server() {
  if (page) return page
  const made = inPageServer()
  const connection = new Connection({ transport: made.connect })
  connection.connect()
  new PresenceRoom({ connection, room: ROOM, user: ben })
  page = made
  return made
}

/** Resolves when the connection of the service is open. */
function opened(dovetail: DovetailService): Promise<void> {
  return new Promise(resolve => {
    const connection = dovetail.connection
    if (!connection || connection.state.value === 'open') return resolve()
    const stop = connection.onStateChange(() => {
      if (connection.state.value !== 'open') return
      stop()
      resolve()
    })
  })
}

class LiveRoom extends Component {
  @service('dovetail') declare dovetail: DovetailService
  @tracked ready = false

  constructor(owner: Owner, args: object) {
    super(owner, args)
    // After the render: `configure()` changes the tracked state of the service at once. The
    // room shows when the connection is open, as in an app that configures in its route.
    void Promise.resolve()
      .then(() =>
        this.dovetail.connection
          ? undefined
          : this.dovetail.configure({ transport: server().connect, user: ana }),
      )
      .then(() => opened(this.dovetail))
      .then(() => (this.ready = true))
  }

  <template>
    {{#if this.ready}}
      <Presence @room={{ROOM}} as |presence|>
        <AvatarStack @presence={{presence}} />
      </Presence>
    {{/if}}
  </template>
}

export const story = { name: 'Dovetail/Presence/A live room' }

export const template = <template>
  <Surface @title="The live presence of a room: Ana (this page) and Ben (a second connection)">
    <LiveRoom />
  </Surface>
</template>
