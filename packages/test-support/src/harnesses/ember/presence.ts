import { Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/** The size of the element of `query` on the screen, as `width x height` in whole pixels. */
export async function sizeOf(query: Query): Promise<string> {
  const box = await query.boundingBox()
  return `${Math.round(box.width)}x${Math.round(box.height)}`
}

/**
 * `<Dovetail::AvatarStack>`: the people in a room. `state()` is `empty` or `present`.
 */
@Harness({ host: testId('dovetail-avatar-stack') })
export class AvatarStackHarness extends DovetailHarness {
  /** The names of the visible avatars, in order. The local user has the name it has. */
  async names(): Promise<string[]> {
    return this.#avatars().map(avatar => avatar.attribute('data-name').then(name => name ?? ''))
  }

  /** The status of each visible avatar: `online` or `away`. */
  async statuses(): Promise<string[]> {
    return this.#avatars().map(avatar => avatar.attribute('data-status').then(s => s ?? ''))
  }

  /** The accessible label of each visible avatar, for example `Ben, away`. */
  async labels(): Promise<string[]> {
    return this.elementBy(testId('dovetail-avatar-label')).texts()
  }

  /**
   * The size of each accessible label on the screen, as `width x height` in whole pixels. A
   * visually hidden label is `1x1` or smaller.
   */
  async labelSizes(): Promise<string[]> {
    return this.elementBy(testId('dovetail-avatar-label')).map(label => sizeOf(label))
  }

  /**
   * The image URL that each visible avatar gives to its image, in order. An empty string when the
   * avatar has no image, for example when the URL policy refuses the URL of the peer.
   */
  async imageUrls(): Promise<string[]> {
    return this.#avatars().map(avatar => avatar.attribute('data-avatar-url').then(url => url ?? ''))
  }

  /** The number of people that the overflow count holds. 0 when it does not show. */
  async overflow(): Promise<number> {
    return Number(await this.self.attribute('data-overflow'))
  }

  /** Puts the pointer on the avatar at `index`. Its tooltip opens. */
  async hoverAvatar(index: number): Promise<void> {
    await this.#avatars().nth(index).hover()
  }

  /** Moves the keyboard focus to the avatar at `index`. Its tooltip opens. */
  async focusAvatar(index: number): Promise<void> {
    await this.#avatars().nth(index).focus()
  }

  /** The text of the open tooltip. */
  async tooltip(): Promise<string> {
    return this.elementBy(testId('dovetail-avatar-tooltip')).text()
  }

  #avatars() {
    return this.elementBy(testId('dovetail-avatar'))
  }
}

/** `<Dovetail::Typing>`: who types. `state()` is `idle` or `typing`; `text()` is the message. */
@Harness({ host: testId('dovetail-typing') })
export class TypingHarness extends DovetailHarness {}

/**
 * `<Dovetail::LiveCursors>`: the pointers of the peers over a container. A pointer position is
 * a fraction (0 to 1) of the size of the container.
 */
@Harness({ host: testId('dovetail-live-cursors') })
export class LiveCursorsHarness extends DovetailHarness {
  /** Puts the local pointer in the container. */
  async pointIn(): Promise<void> {
    await this.self.hover()
  }

  /** The names on the remote pointers, in order. */
  async cursorNames(): Promise<string[]> {
    return this.#cursors().texts()
  }

  /** The position of the pointer of `name`, as `x,y` fractions, or null with no such pointer. */
  async position(name: string): Promise<string | null> {
    const cursors = await this.#cursors().all()
    for (const cursor of cursors) {
      if ((await cursor.text()) !== name) continue
      return `${await cursor.attribute('data-x')},${await cursor.attribute('data-y')}`
    }
    return null
  }

  /** The color of each remote pointer (the `--dovetail-cursor` property), in order. */
  async colors(): Promise<string[]> {
    return this.#cursors().map(async cursor => {
      const style = (await cursor.attribute('style')) ?? ''
      return /--dovetail-cursor:\s*([^;]*)/.exec(style)?.[1]?.trim() ?? ''
    })
  }

  #cursors() {
    return this.elementBy(testId('dovetail-cursor'))
  }
}
