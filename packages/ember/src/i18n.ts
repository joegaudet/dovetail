import { getOwner } from '@ember/owner'
import { format, type Message, type Translator } from './message.ts'

/** A function that makes the text of a message: `format` of msgid, or a translator. */
export type Translate = (message: Message, values?: Record<string, unknown>) => string

/**
 * A built-in string in the language of the app: the text of its `translator:main` (the msgid
 * contract), or the English text when the app has no translator. The context is a component.
 */
export function translate(
  context: object,
  message: Message,
  values?: Record<string, unknown>,
): string {
  const translator = getOwner(context)?.lookup('translator:main') as Translator | undefined
  return translator?.t(message, values) ?? format(message, values)
}
