import {
  IDBFactory,
  IDBCursor,
  IDBCursorWithValue,
  IDBDatabase,
  IDBIndex,
  IDBKeyRange,
  IDBObjectStore,
  IDBOpenDBRequest,
  IDBRequest,
  IDBTransaction,
  IDBVersionChangeEvent,
} from 'fake-indexeddb'

const GLOBALS = {
  IDBCursor,
  IDBCursorWithValue,
  IDBDatabase,
  IDBIndex,
  IDBKeyRange,
  IDBObjectStore,
  IDBOpenDBRequest,
  IDBRequest,
  IDBTransaction,
  IDBVersionChangeEvent,
}

/**
 * Puts an empty in-memory IndexedDB on `scope` (the global scope by default), for the queue
 * and the doc store tests on Node. Each call gives a new, empty `indexedDB`. Returns a function
 * that puts back what was there before.
 */
export function installFakeIndexedDB(scope: object = globalThis): () => void {
  const target = scope as Record<string, unknown>
  const values: Record<string, unknown> = { indexedDB: new IDBFactory(), ...GLOBALS }
  const before = Object.keys(values).map(key => ({
    key,
    had: Object.prototype.hasOwnProperty.call(target, key),
    value: target[key],
  }))
  for (const [key, value] of Object.entries(values)) {
    Object.defineProperty(target, key, { value, configurable: true, writable: true })
  }
  return () => {
    for (const { key, had, value } of before) {
      if (had) Object.defineProperty(target, key, { value, configurable: true, writable: true })
      else delete target[key]
    }
  }
}
