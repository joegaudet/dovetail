import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<DovetailInspector>` of `@dovetail-ts/inspector`. `state()` is the state of the connection
 * (`idle`, `connecting`, `open`, `reconnecting`, `offline` or `closed`), or `none` without a
 * connection.
 */
@Harness({ host: testId('dovetail-inspector') })
export class InspectorHarness extends DovetailHarness {
  /** Each transition of the connection, oldest first: `connect: idle → connecting`. */
  async history(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-transition')).texts()
  }

  /**
   * Each room of the connection, with its feed cursor and its holders: `note:1 @ 3 (2 holders)`
   * (or `note:1 (1 holder)`).
   */
  async rooms(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-room')).texts()
  }

  /** The number of holders of each room (`Connection.holders`), in the order of `rooms()`. */
  async holders(): Promise<number[]> {
    const rooms = await this.elementBy(testId('dovetail-inspector-room')).all()
    return Promise.all(rooms.map(async room => Number(await room.attribute('data-holders'))))
  }

  /** The number of writes in the queue. */
  async queued(): Promise<number> {
    return Number(await this.self.attribute('data-queued'))
  }

  /** Each dead letter: `upsert note 1 (422): The title is empty`. */
  async deadLetters(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-dead-letter')).texts()
  }

  /** Each ledger error: `upsert note 1 (422): The title is empty`. */
  async errors(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-error')).texts()
  }

  /** Each peer of each presence room: `board:1: Ben (online)`. */
  async peers(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-peer')).texts()
  }

  /** Each document: `note:1 body: synced` or `note:1 body: syncing`. */
  async docs(): Promise<string[]> {
    return this.elementBy(testId('dovetail-inspector-doc')).texts()
  }
}
