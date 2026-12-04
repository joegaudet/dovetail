// The awareness of the protocol on plain JSON. The Loro and Automerge engines and the
// presence rooms of core use it.
import type { AwarenessChange, DocAwareness, JsonObject, JsonValue } from './engine'

/** The awareness of the protocol: a JSON state for each client id. */
export class JsonAwareness implements DocAwareness {
  #states = new Map<string, JsonObject>()
  #listeners = new Set<(change: AwarenessChange) => void>()

  constructor(readonly clientId: string) {
    this.#states.set(clientId, {})
  }

  getLocalState(): JsonObject | null {
    return this.#states.get(this.clientId) ?? null
  }

  setLocalState(state: JsonObject | null): void {
    this.#set(this.clientId, state, true)
  }

  setLocalStateField(field: string, value: JsonValue): void {
    const state = this.getLocalState()
    if (state) this.setLocalState({ ...state, [field]: value })
  }

  getStates(): Map<string, JsonObject> {
    return new Map(this.#states)
  }

  applyRemoteState(clientId: string, state: JsonObject | null): void {
    this.#set(clientId, state, false)
  }

  onChange(listener: (change: AwarenessChange) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #set(clientId: string, state: JsonObject | null, local: boolean): void {
    const old = this.#states.get(clientId)
    const change: AwarenessChange = { added: [], updated: [], removed: [], local }
    if (state === null) {
      if (!old) return
      this.#states.delete(clientId)
      change.removed.push(clientId)
    } else {
      if (local && old && JSON.stringify(old) === JSON.stringify(state)) return
      this.#states.set(clientId, state)
      ;(old ? change.updated : change.added).push(clientId)
    }
    for (const listener of this.#listeners) listener(change)
  }
}
