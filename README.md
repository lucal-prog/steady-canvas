# steady-canvas

Keeps a WebGL canvas smooth on slow phones and sharp on fast ones, by choosing the pixel ratio while your page runs. No dependencies.

It came out of a 3D browser game that has to run on a mid-range Android phone. A simple "lower the resolution when it is slow" rule caused three problems there, and this fixes them:

- **It made the picture blurry for nothing.** When your own code is the slow part, fewer pixels do not help. The governor looks at your script time too, and if a lower ratio did not make frames shorter, it goes back.
- **It kept switching.** Every change allocates the canvas again, which is a hitch of its own. A ratio that proved too much is left alone for a minute, then two, then four, up to ten.
- **The screen flashed black.** Resizing a canvas clears it. `fitCanvas` resizes only right before you draw.

## Use with three.js

```js
import { createGovernor, fitCanvas } from 'steady-canvas'

const max = Math.min(window.devicePixelRatio, 2)
const start = Math.min(1.5, max)
let last = performance.now()

const governor = createGovernor({ min: 1, max, start, now: last })
const view = fitCanvas(renderer, renderer.domElement, start)

renderer.setAnimationLoop(() => {
  const now = performance.now()
  if (view.fit()) {
    camera.aspect = view.aspect
    camera.updateProjectionMatrix()
  }

  updateYourGame()
  const script = performance.now() - now

  renderer.render(scene, camera)
  if (governor.frame(now, now - last, script)) view.ratio = governor.ratio
  last = now
})
```

Give the canvas its size with CSS, for example `width: 100%; height: 100%`.

Call `governor.restart(performance.now(), start)` when loading is over, so that slow frames from loading do not count.

`createGovernor` does not touch the page, so it also works without three.js: set your canvas size from `governor.ratio` yourself.

## Options

| Option | Meaning | Default |
| --- | --- | --- |
| `min`, `max` | limits for the pixel ratio | required |
| `start` | the ratio to begin with | required |
| `now` | the current time in ms | required |
| `slow` | median frame time above which it is slow | 23.5 ms |
| `fast` | median frame time below which there is time to spare | 18 ms |

`governor.log` lists the first 24 changes with the reason for each.

## Good to know

The defaults were tuned on a few devices, mainly one phone with a Mali-G57 graphics chip, and aim for about 60 frames a second. Reports from other phones are welcome.

Written with the help of Claude Code. MIT licence.
