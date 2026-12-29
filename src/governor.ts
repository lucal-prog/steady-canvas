/**
 * Picks the pixel ratio to draw a canvas at, from how long recent frames took.
 *
 * - It judges the median of the last 48 frames, so one long frame changes nothing.
 * - It lowers the ratio only when drawing is the slow part. If your own script takes most of the frame, a smaller
 *   picture would not help.
 * - If going down to the minimum does not make frames shorter, it goes back to where it was.
 * - It changes seldom. Every change makes the browser allocate the canvas again, which is a visible hitch on phones. A
 *   ratio that proved too much is not tried again for a minute, then two, then four, up to ten.
 */

const SAMPLES = 48
const SLOW_MS = 23.5
const FAST_MS = 18
const STEP = 0.25
/** how long frames must stay slow before a step down */
const SLOW_FOR_MS = 2500
/** with frames this short, a step up may be tried before the normal wait is over */
const ROOMY_MS = 11
const ROOMY_WAIT_MS = 20_000
/** script time per frame above which drawing is not the slow part */
const BUSY_MS = 11
const MIN_WAIT_MS = 60_000
const MAX_WAIT_MS = 600_000

export interface GovernorOptions {
  /** never draw below this pixel ratio */
  min: number
  /** never draw above this pixel ratio */
  max: number
  /** the ratio to begin with */
  start: number
  /** the current time in ms, from the clock you pass to frame() */
  now: number
  /** median frame time in ms above which it is slow (default 23.5) */
  slow?: number
  /** median frame time in ms below which there is time to spare (default 18) */
  fast?: number
}

export interface Governor {
  /** the pixel ratio to draw at */
  readonly ratio: number
  /** the median frame time when it last looked, in ms */
  readonly frameMs: number
  /** the median script time when it last looked, in ms */
  readonly scriptMs: number
  /** the first 24 changes, each with its reason */
  readonly log: readonly string[]
  /**
   * Call once per frame. Returns true when `ratio` has changed.
   * @param now the time in ms
   * @param gap ms since the previous frame
   * @param script ms your own code took in this frame before drawing
   * @param paused true while nothing should be judged
   * @param pinned true to measure without changing the ratio
   */
  frame(now: number, gap: number, script: number, paused?: boolean, pinned?: boolean): boolean
  /** Start judging afresh at `ratio`, for example when loading is over. Returns true when the ratio changed. */
  restart(now: number, ratio: number): boolean
}

export function createGovernor(options: GovernorOptions): Governor {
  const { min, max } = options
  const slowAt = options.slow ?? SLOW_MS
  const fastAt = options.fast ?? FAST_MS

  const gaps = new Float32Array(SAMPLES)
  const scripts = new Float32Array(SAMPLES)
  const sorted = new Float32Array(SAMPLES)
  let index = 0
  let count = 0
  const median = (values: Float32Array) => {
    sorted.set(values)
    sorted.sort()
    return sorted[SAMPLES >> 1]
  }

  let ratio = options.start
  let frameMs = 0
  let scriptMs = 0
  const log: string[] = []

  let startedAt = options.now
  let judgeFrom = options.now + 5000
  let changedAt = 0
  let roseAt = 0
  let slowSince = 0

  // The ratio that last proved too much: no step up to it before `holdUntil`.
  let cap = Infinity
  let holdUntil = 0
  let holdWait = MIN_WAIT_MS
  let roomyWait = ROOMY_WAIT_MS

  // A way down in progress: where it began, and how long frames were then. No new one before `downBlockedUntil`.
  let descent: { from: number; frameMs: number } | null = null
  let downBlockedUntil = 0
  let downWait = MIN_WAIT_MS

  const change = (now: number, to: number, pause: number, why: string) => {
    if (log.length < 24) {
      const at = ((now - startedAt) / 1000).toFixed(0)
      log.push(`${at}s ${ratio.toFixed(2)} -> ${to.toFixed(2)} ${why} (frame ${frameMs.toFixed(1)} ms, script ${scriptMs.toFixed(1)} ms)`)
    }
    ratio = to
    count = index = 0
    slowSince = 0
    judgeFrom = now + pause
    changedAt = now
    return true
  }

  // One way down counts once, however many steps it takes.
  const tooMuch = (now: number, value: number, sameDescent: boolean) => {
    cap = value
    if (sameDescent) return
    holdUntil = now + holdWait
    holdWait = Math.min(MAX_WAIT_MS, holdWait * 2)
  }

  return {
    get ratio() {
      return ratio
    },
    get frameMs() {
      return frameMs
    },
    get scriptMs() {
      return scriptMs
    },
    log,

    frame(now, gap, script, paused = false, pinned = false) {
      gaps[index] = gap
      scripts[index] = script
      index = (index + 1) % SAMPLES
      if (count < SAMPLES) count++
      if (now < judgeFrom || count < SAMPLES || paused) return false

      frameMs = median(gaps)
      scriptMs = median(scripts)
      if (pinned) return false

      const slow = frameMs > slowAt
      if (!slow) slowSince = 0
      else if (!slowSince) slowSince = now

      // It has held for two minutes at a ratio that was once too much: forget that.
      if (ratio >= cap - 1e-6 && now - changedAt > 120_000) {
        cap = Infinity
        holdWait = MIN_WAIT_MS
        roomyWait = ROOMY_WAIT_MS
      }

      if (descent) {
        if (frameMs < descent.frameMs * 0.85 || !slow) {
          descent = null // it helped
        } else if (ratio <= min || scriptMs > BUSY_MS) {
          const from = descent.from
          descent = null
          downBlockedUntil = now + downWait
          downWait = Math.min(MAX_WAIT_MS, downWait * 2)
          if (from > ratio) return change(now, from, 2500, 'no help, back')
        }
      }

      const veryLong = frameMs > 40
      if (slow && ratio > min && now > downBlockedUntil && scriptMs <= BUSY_MS && (veryLong || now - slowSince >= SLOW_FOR_MS)) {
        if (roseAt && now - roseAt < 9000) {
          tooMuch(now, ratio, false)
          roseAt = 0
          roomyWait = Math.min(300_000, roomyWait * 2)
          return change(now, Math.max(min, ratio - STEP), 1500, 'step up undone')
        }
        roseAt = 0
        tooMuch(now, ratio, descent !== null)
        if (!descent) descent = { from: ratio, frameMs }
        // Half the way to the minimum, rounded down to whole steps. All of it when frames are very long.
        const by = veryLong ? ratio - min : Math.max(STEP, Math.floor((ratio - min) / 2 / STEP) * STEP)
        return change(now, Math.max(min, ratio - by), 1500, 'slow')
      }

      const roomy = frameMs < ROOMY_MS && now - changedAt > roomyWait
      const mayRise = now > holdUntil || roomy || ratio + STEP < cap - 1e-6
      if (frameMs < fastAt && ratio < max && mayRise && now - changedAt > 6000 && !descent) {
        roseAt = now
        return change(now, Math.min(max, ratio + STEP), 2500, 'time to spare')
      }
      return false
    },

    restart(now, to) {
      const before = ratio
      ratio = to
      count = index = 0
      judgeFrom = now + 3000
      changedAt = roseAt = holdUntil = downBlockedUntil = 0
      holdWait = downWait = MIN_WAIT_MS
      roomyWait = ROOMY_WAIT_MS
      slowSince = 0
      cap = Infinity
      descent = null
      startedAt = now
      return before !== to
    },
  }
}
