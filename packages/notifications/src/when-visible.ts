// A modifier that calls a function each time its element comes into view. The feed uses it to
// load older items on scroll.
import { capabilities, setModifierManager } from '@ember/modifier'
import type { ModifierLike } from '@glint/template'

interface State {
  callback: () => void
  observer?: IntersectionObserver
}

class WhenVisibleManager {
  capabilities = capabilities('3.22')

  createModifier(): State {
    return { callback: () => {} }
  }

  installModifier(state: State, element: Element, args: { positional: unknown[] }): void {
    state.callback = args.positional[0] as () => void
    state.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) state.callback()
    })
    state.observer.observe(element)
  }

  updateModifier(state: State, args: { positional: unknown[] }): void {
    state.callback = args.positional[0] as () => void
  }

  destroyModifier(state: State): void {
    state.observer?.disconnect()
  }
}

/** `{{whenVisible this.load}}`: calls `load` when the element comes into view. */
export const whenVisible = setModifierManager(
  () => new WhenVisibleManager(),
  {},
) as unknown as ModifierLike<{ Element: Element; Args: { Positional: [() => void] } }>
