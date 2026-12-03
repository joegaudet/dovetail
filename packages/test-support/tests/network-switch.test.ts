import { describe, expect, it } from 'vitest'
import { NetworkSwitch } from '../src/index.ts'

describe('NetworkSwitch', () => {
  it('starts online, with no delay and no failure', () => {
    const network = new NetworkSwitch()
    expect(network.mode).toBe('online')
    expect(network.isOnline).toBe(true)
    expect(network.delay()).toBe(0)
    expect(network.drops()).toBe(false)
  })

  it('tells its listeners when the mode changes, and not when it stays the same', () => {
    const network = new NetworkSwitch()
    const modes: string[] = []
    const stop = network.subscribe(mode => modes.push(mode))
    network.set('offline')
    network.set('offline')
    network.set('slow')
    stop()
    network.set('online')
    expect(modes).toEqual(['offline', 'slow'])
  })

  it('is offline only in the offline mode', () => {
    const network = new NetworkSwitch()
    network.set('offline')
    expect(network.isOnline).toBe(false)
    network.set('flaky')
    expect(network.isOnline).toBe(true)
  })

  it('delays each message by the latency in the slow mode', () => {
    const network = new NetworkSwitch({ latency: 400 })
    network.set('slow')
    expect(network.delay()).toBe(400)
  })

  it('drops connections at the given rate in the flaky mode, the same way for the same seed', () => {
    const run = (seed: number) => {
      const network = new NetworkSwitch({ seed, dropRate: 0.3 })
      network.set('flaky')
      return Array.from({ length: 1000 }, () => network.drops())
    }
    const drops = run(7)
    expect(drops).toEqual(run(7))
    expect(drops).not.toEqual(run(8))
    const rate = drops.filter(Boolean).length / drops.length
    expect(rate).toBeGreaterThan(0.25)
    expect(rate).toBeLessThan(0.35)
  })

  it('sends the online and offline events of the browser to its target', () => {
    const target = new EventTarget()
    const events: string[] = []
    target.addEventListener('online', () => events.push('online'))
    target.addEventListener('offline', () => events.push('offline'))
    const network = new NetworkSwitch({ target })
    network.set('offline')
    network.set('slow')
    network.set('flaky')
    network.set('online')
    expect(events).toEqual(['offline', 'online'])
  })
})
