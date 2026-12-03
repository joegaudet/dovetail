// Every story as a test: it renders with no error, its play function passes, and it passes its
// axe audit in the light and in the dark theme. `jigStoryTests` 0.2.0 does not run axe, so each
// story gets a play function here that runs the story's own play function and then the audits.
// The Jig page does not get it.
import { jigStoryTests } from '@jig-ts/test'
import type { PlayContext } from '@jig-ts/ember'
import { allStories } from '../jig/stories.ts'
import { a11yAuditChecked } from './helpers/a11y-audit-checked.ts'

interface StoryModule {
  story: { play?: (context: PlayContext) => Promise<void> | void }
}

/** Waits until the CSS transitions end, so axe reads the final colors of the theme. */
async function transitionsDone() {
  await new Promise(resolve => requestAnimationFrame(resolve))
  // Only transitions end: a skeleton shimmer is an animation that runs for ever.
  const transitions = document.getAnimations().filter(a => a instanceof CSSTransition)
  await Promise.all(transitions.map(transition => transition.finished.catch(() => undefined)))
}

/** The audit with Joinery's dark tokens (the `.dark` class on <html>, as an app sets it). */
async function darkAudit(element: HTMLElement) {
  const root = document.documentElement
  root.classList.add('dark')
  try {
    await transitionsDone()
    await a11yAuditChecked(element)
  } catch (error) {
    throw new Error(`dark theme: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    })
  } finally {
    root.classList.remove('dark')
  }
}

const audited = (module: StoryModule) => ({
  ...module,
  story: {
    ...module.story,
    play: async (context: PlayContext) => {
      await module.story.play?.(context)
      await a11yAuditChecked(context.element)
      await darkAudit(context.element)
    },
  },
})

jigStoryTests({
  stories: Object.fromEntries(
    Object.entries(allStories).map(([file, module]) => [file, audited(module as StoryModule)]),
  ),
})
