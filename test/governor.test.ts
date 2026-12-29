import { describe, expect, it } from 'vitest'
import { createGovernor, type Governor } from '../src/governor'

// A made-up phone at 60 Hz: `gpu` gives the drawing time at a pixel ratio, and a frame that misses a refresh waits for
// the next one.
function run(g: Governor, seconds: number, gpu: (ratio: number) => number, script: number, from = 0) {
  let now = from
  const seen: number[] = []
  while (now < from + seconds * 1000) {
    const gap = Math.ceil(Math.max(gpu(g.ratio), script + 3) / 16.67) * 16.67
    now += gap
    g.frame(now, gap, script)
    seen.push(g.ratio)
  }
  return { now, seen }
}
const changes = (seen: number[]) => seen.filter((v, k) => k > 0 && v !== seen[k - 1]).length

describe('createGovernor', () => {
  it('goes up to the maximum when there is time to spare', () => {
    const g = createGovernor({ min: 1, max: 2, start: 1.5, now: 0 })
    run(g, 60, () => 9, 5)
    expect(g.ratio).toBe(2)
  })

  it('comes down when drawing is too slow, then stays put', () => {
    const g = createGovernor({ min: 1, max: 2, start: 2, now: 0 })
    const { seen } = run(g, 40, (r) => 9 * r * r, 5)
    expect(g.ratio).toBeGreaterThanOrEqual(1)
    expect(g.ratio).toBeLessThanOrEqual(1.25)
    const late = seen.slice(Math.floor(seen.length * 0.6))
    expect(Math.max(...late) - Math.min(...late)).toBeLessThanOrEqual(0.25)
  })

  it('leaves the ratio alone when the script is the slow part', () => {
    const g = createGovernor({ min: 1, max: 2, start: 2, now: 0 })
    run(g, 60, () => 8, 20)
    expect(g.ratio).toBe(2)
    expect(g.log).toHaveLength(0)
  })

  it('goes back up when a lower ratio does not help', () => {
    const g = createGovernor({ min: 1, max: 2, start: 2, now: 0 })
    const { seen } = run(g, 30, () => 30, 6)
    expect(Math.min(...seen)).toBe(1)
    expect(g.ratio).toBe(2)
  })

  it('changes seldom on a phone that holds 1.75 but not 2', () => {
    const g = createGovernor({ min: 1, max: 2, start: 2, now: 0 })
    const { seen } = run(g, 600, (r) => 4 + 3.8 * r * r, 6)
    expect(changes(seen)).toBeLessThanOrEqual(9)
    expect(g.ratio).toBe(1.75)
    expect(seen.filter((v) => v === 1.75).length / seen.length).toBeGreaterThan(0.9)
  })

  it('judges nothing while paused, and changes nothing while pinned', () => {
    const g = createGovernor({ min: 1, max: 2, start: 2, now: 0 })
    let now = 0
    for (let k = 0; k < 600; k++) g.frame((now += 50), 50, 5, true)
    expect(g.frameMs).toBe(0)
    for (let k = 0; k < 600; k++) g.frame((now += 50), 50, 5, false, true)
    expect(g.frameMs).toBe(50)
    expect(g.ratio).toBe(2)
  })

  it('starts afresh after loading', () => {
    const g = createGovernor({ min: 1, max: 2, start: 1.5, now: 0 })
    const { now } = run(g, 12, (r) => (r > 1.25 ? 33 : 16), 6)
    expect(g.ratio).toBeLessThan(1.5)
    expect(g.restart(now, 1.5)).toBe(true)
    run(g, 20, () => 8, 2, now)
    expect(g.ratio).toBe(2)
  })
})
