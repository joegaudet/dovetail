import { describe, expect, it } from 'vitest'
import { connectionLabel, connectionStatus } from '../src/status.ts'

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
