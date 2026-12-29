import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fitCanvas } from '../src/fit-canvas'

let resized: () => void
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resized = callback }
    observe() {}
    disconnect() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

function setup() {
  const canvas = { clientWidth: 385, clientHeight: 651, width: 300, height: 150 }
  let size = [0, 0], ratio = 1, calls = 0
  const renderer = {
    getSize: (t: any) => t.set(size[0], size[1]),
    getPixelRatio: () => ratio,
    setDrawingBufferSize(w: number, h: number, r: number) {
      calls++
      size = [w, h]
      ratio = r
      canvas.width = Math.floor(w * r)
      canvas.height = Math.floor(h * r)
    },
  }
  const view = fitCanvas(renderer, canvas as unknown as HTMLCanvasElement, 1.75)
  return { canvas, view, calls: () => calls }
}

it('resizes only in fit(), and only when something changed', () => {
  const { canvas, view, calls } = setup()
  expect(calls()).toBe(0)
  expect(view.fit()).toBe(true)
  expect(canvas.width).toBe(673) // 385 * 1.75 = 673.75, rounded down
  view.fit()
  resized()
  expect(view.fit()).toBe(false)
  expect(calls()).toBe(1)
})

it('takes up a new ratio at the next fit()', () => {
  const { canvas, view, calls } = setup()
  view.fit()
  view.ratio = 1
  expect(calls()).toBe(1)
  expect(view.fit()).toBe(false)
  expect(canvas.width).toBe(385)
})

it('waits while the canvas is hidden', () => {
  const { canvas, view, calls } = setup()
  canvas.clientWidth = 0
  expect(view.fit()).toBe(false)
  expect(calls()).toBe(0)
  canvas.clientWidth = 400
  expect(view.fit()).toBe(true)
  expect(view.width).toBe(400)
})
