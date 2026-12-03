import { describe, expect, it } from 'vitest'
import { connectionLabel, connectionStatus, syncStatus, typingText } from '../src/status.ts'

describe('connectionStatus', () => {
  it('is offline when the device is offline, whatever the state', () => {
    expect(connectionStatus('open', false)).toBe('offline')
  })

  it('maps each connection state', () => {
    expect(connectionStatus('open', true)).toBe('online')
    expect(connectionStatus('reconnecting', true)).toBe('reconnecting')
    expect(connectionStatus('offline', true)).toBe('offline')
    expect(connectionStatus('closed', true)).toBe('offline')
    expect(connectionStatus('idle', true)).toBe('connecting')
    expect(connectionStatus('connecting', true)).toBe('connecting')
  })
})

describe('connectionLabel', () => {
  it('adds the queued count only when there are queued writes', () => {
    expect(connectionLabel('online', 0)).toBe('Online')
    expect(connectionLabel('offline', 3)).toBe('Offline · 3 queued')
  })
})

describe('syncStatus', () => {
  it('is saved when nothing waits', () => {
    expect(syncStatus('online', 0)).toEqual({ state: 'saved', text: 'Saved' })
    expect(syncStatus('reconnecting', 0)).toEqual({ state: 'saved', text: 'Saved' })
  })

  it('is syncing when writes wait and the device is online', () => {
    expect(syncStatus('online', 3)).toEqual({ state: 'syncing', text: 'Syncing 3 changes' })
    expect(syncStatus('reconnecting', 1)).toEqual({ state: 'syncing', text: 'Syncing 1 change' })
  })

  it('is offline when the device is offline', () => {
    expect(syncStatus('offline', 3)).toEqual({ state: 'offline', text: 'Offline: 3 changes wait' })
    expect(syncStatus('offline', 1)).toEqual({ state: 'offline', text: 'Offline: 1 change waits' })
    expect(syncStatus('offline', 0)).toEqual({
      state: 'offline',
      text: 'Offline: all changes saved',
    })
  })
})

describe('typingText', () => {
  it('names one, two, or counts more people', () => {
    expect(typingText([])).toBe('')
    expect(typingText(['Ana'])).toBe('Ana is typing')
    expect(typingText(['Ana', 'Ben'])).toBe('Ana and Ben are typing')
    expect(typingText(['Ana', 'Ben', 'Cy'])).toBe('3 people are typing')
  })
})
