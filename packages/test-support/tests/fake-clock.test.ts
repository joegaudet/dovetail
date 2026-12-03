import { describe, expect, it } from 'vitest'
import { FakeClock } from '../src/index.ts'

describe('FakeClock', () => {
  it('starts at the time it is given, and moves only on tick', () => {
    const clock = new FakeClock(1000)
    expect(clock.now()).toBe(1000)
    clock.tick(250)
    expect(clock.now()).toBe(1250)
  })

  it('runs each timer when its time comes, in time order', () => {
    const clock = new FakeClock()
    const runs: string[] = []
    clock.setTimeout(() => runs.push('b'), 20)
    clock.setTimeout(() => runs.push('a'), 10)
    clock.setTimeout(() => runs.push('c'), 20)
    clock.tick(15)
    expect(runs).toEqual(['a'])
    clock.tick(5)
    expect(runs).toEqual(['a', 'b', 'c'])
  })

  it('gives each timer the time of its own deadline', () => {
    const clock = new FakeClock(0)
    const times: number[] = []
    clock.setTimeout(() => times.push(clock.now()), 10)
    clock.setTimeout(() => times.push(clock.now()), 30)
    clock.tick(100)
    expect(times).toEqual([10, 30])
    expect(clock.now()).toBe(100)
  })

  it('runs a timer that a timer sets, when it is inside the tick', () => {
    const clock = new FakeClock()
    const runs: number[] = []
    clock.setTimeout(() => {
      runs.push(clock.now())
      clock.setTimeout(() => runs.push(clock.now()), 5)
    }, 5)
    clock.tick(10)
    expect(runs).toEqual([5, 10])
  })

  it('does not run a cleared timer', () => {
    const clock = new FakeClock()
    let ran = false
    const id = clock.setTimeout(() => (ran = true), 5)
    clock.clearTimeout(id)
    clock.tick(10)
    expect(ran).toBe(false)
    expect(clock.pending).toBe(0)
  })

  it('repeats an interval until it is cleared', () => {
    const clock = new FakeClock()
    let count = 0
    const id = clock.setInterval(() => count++, 10)
    clock.tick(35)
    expect(count).toBe(3)
    clock.clearInterval(id)
    clock.tick(100)
    expect(count).toBe(3)
  })

  it('runs every pending timer with runAll, and stops a timer loop', () => {
    const clock = new FakeClock()
    let count = 0
    clock.setTimeout(() => count++, 1000)
    clock.setTimeout(() => count++, 5000)
    clock.runAll()
    expect(count).toBe(2)
    expect(clock.now()).toBe(5000)
    const loop = () => clock.setTimeout(loop, 1)
    loop()
    expect(() => clock.runAll()).toThrow(/runAll/)
  })

  it('refuses to move back', () => {
    expect(() => new FakeClock().tick(-1)).toThrow(/tick/)
  })
})
