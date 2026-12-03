import { afterEach, describe, expect, it } from 'vitest'
import { installFakeIndexedDB } from '../src/index.ts'

const open = (name: string) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('writes')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

describe('installFakeIndexedDB', () => {
  let uninstall = () => {}
  afterEach(() => uninstall())

  it('gives the global scope a working indexedDB', async () => {
    uninstall = installFakeIndexedDB()
    const db = await open('queue')
    await done(db.transaction('writes', 'readwrite').objectStore('writes').put({ n: 1 }, 'w1'))
    expect(await done(db.transaction('writes').objectStore('writes').get('w1'))).toEqual({ n: 1 })
    expect(IDBKeyRange.only('w1').includes('w1')).toBe(true)
    db.close()
  })

  it('starts empty each time, so each test has its own databases', async () => {
    uninstall = installFakeIndexedDB()
    const first = await open('queue')
    await done(first.transaction('writes', 'readwrite').objectStore('writes').put(1, 'k'))
    first.close()
    uninstall()
    uninstall = installFakeIndexedDB()
    const second = await open('queue')
    expect(await done(second.transaction('writes').objectStore('writes').count())).toBe(0)
    second.close()
  })

  it('puts back what was there before', () => {
    const scope: Record<string, unknown> = { indexedDB: 'real' }
    const restore = installFakeIndexedDB(scope)
    expect(scope['indexedDB']).not.toBe('real')
    restore()
    expect(scope['indexedDB']).toBe('real')
    expect('IDBKeyRange' in scope).toBe(false)
  })
})
