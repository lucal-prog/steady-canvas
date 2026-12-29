/**
 * Keeps a three.js canvas the size of its box, and resizes it only at the top of a frame.
 *
 * Setting a canvas's width or height clears it. If that happens after the frame was drawn, for example in a
 * ResizeObserver callback, the screen shows one empty frame: a black flash. So a resize only marks the canvas here,
 * and fit() does the work right before you draw.
 */

/** The parts of three.js's WebGLRenderer that are used. */
export interface RendererLike {
  getSize(target: any): unknown
  getPixelRatio(): number
  setDrawingBufferSize(width: number, height: number, pixelRatio: number): void
}

export interface CanvasFit {
  /** device pixels per CSS pixel. Set it, and the next fit() applies it. */
  ratio: number
  /** size in CSS pixels when last fitted */
  readonly width: number
  readonly height: number
  readonly aspect: number
  /** Call at the top of every frame, before drawing. Returns true when the box changed size: update your camera. */
  fit(): boolean
  dispose(): void
}

export function fitCanvas(renderer: RendererLike, canvas: HTMLCanvasElement, startRatio: number): CanvasFit {
  let ratio = startRatio
  let width = 0
  let height = 0
  let dirty = true
  // stands in for a THREE.Vector2, so that this package needs no dependency
  const size = {
    x: 0,
    y: 0,
    set(x: number, y: number) {
      size.x = x
      size.y = y
      return size
    },
  }
  const observer = new ResizeObserver(() => {
    dirty = true
  })
  observer.observe(canvas)

  return {
    get ratio() {
      return ratio
    },
    set ratio(value: number) {
      if (value === ratio) return
      ratio = value
      dirty = true
    },
    get width() {
      return width || 1
    },
    get height() {
      return height || 1
    },
    get aspect() {
      return (width || 1) / (height || 1)
    },
    fit() {
      if (!dirty) return false
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      if (!w || !h) return false // hidden or not laid out yet: try again next frame
      dirty = false
      const changed = w !== width || h !== height
      width = w
      height = h
      renderer.getSize(size)
      // three.js rounds the drawing buffer down, so compare the same way.
      const same =
        canvas.width === Math.floor(w * ratio) &&
        canvas.height === Math.floor(h * ratio) &&
        size.x === w &&
        size.y === h &&
        renderer.getPixelRatio() === ratio
      if (!same) renderer.setDrawingBufferSize(w, h, ratio)
      return changed
    },
    dispose() {
      observer.disconnect()
    },
  }
}
