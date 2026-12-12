# iWatch 3D

[Open the live demo](https://jeantimex.github.io/iwatch/) · [Run locally](#run-locally) · [How the grid works](#how-the-grid-works) · [Error report](#error-report) · [Tune the layout](#tune-the-layout)

Explore the Apple Watch Ultra 3 and Series 8 in Three.js. Choose a model, try different case finishes and bands, or switch to a custom round display.

<p>
  <img src="docs/rectangular-watch-dark.png" width="49%" alt="Ultra 3 with a rectangular display and orange band in the dark studio. Calendar is centered.">
  <img src="docs/round-watch-light.png" width="49%" alt="The custom round display with a navy band in the light studio. The same grid tapers toward the circular rim.">
  <img src="docs/series8-rectangle-dark.png" width="49%" alt="Angled Series 8 with a gold stainless steel case, curved rectangular glass and a Starlight Sport Loop in the dark studio.">
  <img src="docs/series8-round-light.png" width="49%" alt="Angled Series 8 with a custom round display, red aluminum case and red Sport Loop in the light studio.">
</p>

Drag the case to rotate the watch. Drag the screen to browse apps, or scroll over the Digital Crown to move one row at a time. Hold an icon to rearrange the menu. Click the crown to finish editing.

## Run locally

```sh
npm ci
npm run dev
```

On the Vite server, open `/` for the watch or [`/comparison/`](comparison/index.html) for the layout lab. In the lab, switch frames with **←** and **→**, drag the colored circles, or click the difference map for 4× zoom. The simulator screenshots stay out of the production build.

## How the grid works

**Start with one circle at the center of the screen.** Add its neighbors, stagger the rows, then bend the grid and resize the circles. Follow the gold circle through all five steps. It represents Contacts in [simulator frame p00](comparison/references/p00.png).

![Five steps build the menu from one circle. First add a row, then a honeycomb. Apply the calibrated centers before changing the radii.](docs/layout/build-grid.svg)

The animation separates the steps so you can see what each one changes. The viewer calculates the final center and radius together. The watch uses its own app list, with Calendar initially centered. This walkthrough covers the **rectangular display**. The custom [round display](src/device/round-grid.ts) compresses distances radially.

**Try it yourself.** Create `grid.html` anywhere and paste in this starter. Add each step's JavaScript **inside the same script tag**, below the previous step. Save and refresh after each step. You only need a browser. By step 5 you will have recreated the 13 visible circles in [p00](comparison/references/p00.png).

```html
<!doctype html>
<meta charset="utf-8" />
<canvas width="422" height="514" style="background: black"></canvas>
<script>
  // Append the five JavaScript blocks here.
</script>
```

### 1. Place the anchor

<img align="right" width="210" src="docs/layout/step-1.svg" alt="One gold circle at the center of the 422 by 514 canvas.">

Start with Contacts at the center. Canvas coordinates start in the top left, so half the width and half the height give **(211, 257)**. Let `x` and `y` describe offsets from that point. Positive values go right and down.

```js
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
const cx = canvas.width / 2
const cy = canvas.height / 2
const gold = '#ffce55'

function paint(circles) {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const { x, y, radius = 40, color } of circles) {
    ctx.beginPath()
    ctx.arc(cx + x, cy + y, radius, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }
}

const anchor = { x: 0, y: 0, color: gold }
paint([anchor])
```

**Check** — You should see one gold circle, 80 px across. Each call to `paint` clears the previous drawing so old positions never show through.

<br clear="both">

### 2. Add two neighbors

<img align="right" width="210" src="docs/layout/step-2.svg" alt="Three equal circles centered at x coordinates 97, 211 and 325.">

Put one neighbor on either side. Use the nominal drag pitch of 114 px horizontally and 106 px vertically for the flat sketch. Pitch is the distance **between centers**.

```js
const pitchX = 114
const pitchY = 106
const left = { x: -pitchX, y: 0, color: '#c3cad4' }
const right = { x: pitchX, y: 0, color: '#68748c' }

paint([left, anchor, right])
```

**Check** — The centers are at x = 97, 211 and 325. Each gap is 114 − 80 = 34 px. Try changing `pitchX` to 100 and the gap drops to 20 px. Restore 114 before continuing.

<br clear="both">

### 3. Stagger the rows

<img align="right" width="210" src="docs/layout/step-3.svg" alt="Four rows of equal circles. The four-wide rows shift by half a column relative to the three-wide rows.">

Switch from pixels to **slots**. In a row of `n` icons, subtract `(n − 1) / 2` from each zero-based column index. Three icons land at −1, 0, 1. Four land at −1.5, −0.5, 0.5, 1.5. This gives the half-column stagger automatically.

The reference shows two rows above Contacts and one below. Its bottom row has one empty slot on the right. Count that slot when centering the row, then skip it when drawing.

```js
const rows = [
  ['#56db9c', '#9faabf', '#6abcf6'],
  ['#79ddff', '#40bcbc', '#fc6b88', '#fa8059'],
  [left.color, gold, right.color],
  ['#a181f1', '#ef79ad', '#409cfa', null],
]

const slots = rows.flatMap((row, j) =>
  row
    .map((color, i) => ({
      u: i - (row.length - 1) / 2,
      v: j - 2,
      color,
    }))
    .filter((slot) => slot.color !== null),
)

paint(
  slots.map(({ u, v, color }) => ({
    x: u * pitchX,
    y: v * pitchY,
    color,
  })),
)
```

**Check** — You should see 13 circles, all with radius 40. The two closest icons above Contacts sit 57 px to either side of the centerline. At exactly half a column, the mint circle is equally far from its two lower neighbors.

<br clear="both">

![Three examples shift the upper row by 0, 28.5 and 57 pixels while the lower row stays fixed.](docs/layout/stagger-effect.svg)

### 4. Bend the grid

<img align="right" width="210" src="docs/layout/step-4.svg" alt="The same 13 circles at their projected centers, still with a uniform 40 pixel radius.">

Compare the flat sketch with [p00](comparison/references/p00.png). In the sketch, all four icons above Contacts sit at y = 151. In the simulator the inner pair sits at **152** and the outer pair at **162**. A single scale factor cannot create that bend.

For this one frame, symmetry lets us describe all 13 positions with six samples from the [calibrated surface](src/device/rect-surface.json). Use absolute slot coordinates as keys. Each entry contains the horizontal offset, vertical offset and radius in pixels. Leave the radius aside until step 5.

```js
const samples = {
  '0,0': [0, 0, 53.5],
  '1,0': [117.98, 0, 47.27],
  '0.5,1': [55.98, 104.99, 46.51],
  '1.5,1': [160, 95, 40.14],
  '0,2': [0, 193.96, 40.67],
  '1,2': [104.99, 189.99, 36.19],
}

function sample(u, v) {
  return samples[[Math.abs(u), Math.abs(v)].join(',')]
}

const bent = slots.map(({ u, v, color }) => {
  const [dx, dy] = sample(u, v)
  return { x: Math.sign(u) * dx, y: Math.sign(v) * dy, color }
})

paint(bent)
```

**Check** — The upper-left slot `(−1.5, −1)` moves from (40, 151) to (51, 162). Its right-hand mirror lands at (371, 162). The centers now follow an arc, but every radius is still 40 px.

<br clear="both">

### 5. Size each icon

<img align="right" width="210" src="docs/layout/step-5.svg" alt="Finished p00 layout. Contacts is largest at the center and the outer icons taper toward the edges.">

Keep the centers from step 4. Read the third number from the same sample for each slot. A reflection changes the direction of an offset, while the radius stays positive.

```js
const finished = bent.map((circle, i) => {
  const { u, v } = slots[i]
  const [, , radius] = sample(u, v)
  return { ...circle, radius }
})

paint(finished)
```

**Check** — Contacts grows to a radius of 53.50 px. The top corners shrink to 36.19 px. Compare your canvas with the [p00 screenshot baseline](tests/screenshots/p00.png).

<br clear="both">

![The inner two icons are 10 pixels higher and about 6.4 pixels larger in radius than the outer two. Dashed circles show a flat grid for comparison.](docs/layout/bend-row.svg)

## From a single frame to a moving grid

Six samples cover this particular arrangement. Dragging introduces fractional coordinates between samples. The watch uses [`watchBubble`](src/device/rect-grid.ts) for steps 4 and 5 at every position, including the final snap.

```ts
import { watchBubble } from './src/device/rect-grid'

function project(panX: number, panY: number) {
  return slots.map(({ u, v, color }) => ({
    ...watchBubble(u + panX, v + panY),
    color,
  }))
}
```

The tutorial follows [the simulator's slots](comparison/slots.json), with Contacts at row index 2. The watch starts with Calendar at row index 3 and stores one column as 92 logical units and one row as 80. Both layouts use the same projection once the offsets are expressed in slots.

Subtract one from `panY` and keep every icon in its original slot. Contacts travels up about 107 pixels, shrinking from a radius of 53.5 to 47.8 pixels. The uppermost icons travel much less and almost disappear. Every icon gets the same logical offset. The projection determines how far each one travels on screen.

![Contacts moves from the middle of p00 to one row above the middle in p01. The center panel animates the same 13 slots.](docs/layout/contacts-drag.svg)

## From simulator screenshots to a fitted surface

This is an empirical reconstruction from [13 Apple Watch simulator screenshots](comparison/references). The images reveal where the icons were drawn. Apple's internal layout equations and the exact finger positions are unknown.

### Measure the circle around each icon

Start with the bounding box of the visible silhouette. Its midpoint estimates the center, and the average of its width and height divided by two estimates the radius. Scan outward along 360 rays, one per degree. Near the boundary, interpolate the image brightness and mark the first point where it falls to half the local brightness just inside the icon.

![A radial measurement diagram and an example intensity curve crossing the half-brightness threshold.](docs/layout/measure-edge.svg)

A radius error pushes all the measured edges in the same direction. A center error pushes opposite sides in opposite directions. For small corrections, a ray at angle θ gives one equation:

```math
d_\theta \approx \Delta x\cos\theta + \Delta y\sin\theta + \Delta r
```

Here $d_\theta$ is the measured edge distance minus the initial radius. Solve the 360 equations by least squares for three corrections. For example, if the right edge is 2 px farther out and the left edge is 2 px closer in, shift the center 2 px right. If both are 2 px farther out, grow the radius by 2 px.

### Recover the drag from the whole frame

Contacts is **slot 8** in the comparison data. It anchors the identity of the rows while the grid moves. Each frame gets one shared pair of pan values, even when only six icons are visible.

| Frame                                | Estimated pan in slots | Measured Contacts center | Measured radius |
| ------------------------------------ | ---------------------- | ------------------------ | --------------: |
| [p00](comparison/references/p00.png) | (0, 0)                 | (210.99, 257.00)         |        53.49 px |
| [p01](comparison/references/p01.png) | (0, −1)                | (210.69, 150.22)         |        47.85 px |
| [p02](comparison/references/p02.png) | (−0.60828, −1.00465)   | (148.98, 151.87)         |        46.65 px |

Why fit all the icons? Between p00 and p01, Contacts moves up 106.78 px. Settings, two rows above it, moves from y = 63.02 to 24.16, just 38.86 px. Dividing each displacement by a fixed row height would give conflicting drag estimates.

For example, in p02 the measured Contacts offset is (−62.02, −105.13) px. Dividing by the nominal pitch of (114, 106) gives a first guess of (−0.544, −0.992) slots. Apply that guess to **all 12 visible icons**, project them and sum the squared errors in X, Y and radius. Adjusting the shared offset and the shape of the surface together gives the fitted (−0.60828, −1.00465) above. The same offset applies to every slot in p02.

We anchored p00 at zero, estimated the other offsets together with a coarse surface by regularized least squares, then refined the fit. The regularization penalized abrupt changes between neighboring samples. The resulting [frame measurements and pan values](comparison/frames.json) and [coarse grid](comparison/seed.json) are saved inputs. Each circle is `[centerX, centerY, radius]` in pixels. A hidden slot is `null`.

### Fit the remaining error

[calibrate.py](comparison/calibrate.py) starts from those saved inputs. It rebuilds the profiles without rerunning image extraction or estimating pan again.

1. Interpolate the 6 × 8 seed onto a 26 × 15 grid. The spacing becomes 0.1 column horizontally and 0.25 row vertically.
2. Evaluate the grid at every visible slot plus its frame's pan. Subtract each prediction from the measurement.
3. Spread the corrections smoothly to nearby grid points. Near the center, mirror the corrections with the same symmetry as X, Y and R. Far from measurements, the seed has more influence.
4. Taper the radius to zero at the outer boundary. Save the **still** grid and extract the anchors for the watch.

<details>
<summary>How the correction is calculated</summary>

Fit X, Y and R separately. For one channel, let $S$ be the initial grid and $z$ the vector of 153 measured values. For X and Y, subtract the screen center first. The rows of $A$ and $B$ contain horizontal and vertical cubic interpolation weights for each observation. The predicted value for observation $i$ is $B_i S A_i^T$.

The residual vector $e$ is the measurement minus that prediction. Let $C_x$ and $C_y$ describe how strongly neighboring grid points move together. The script uses a Gaussian $\exp(-(d/w)^2)$, with a reflected term at the origin. The widths are 1.8 horizontal and 1.68 vertical grid intervals.

```math
K = (A C_x A^T) \odot (B C_y B^T), \qquad (K + \lambda I)\alpha = e
```

```math
S_{\mathrm{fit}} = S + (B C_y)^T \operatorname{diag}(\alpha) (A C_x)
```

The symbol $\odot$ means elementwise multiplication. The regularization parameter $\lambda = 0.0012$ limits how aggressively the surface follows individual measurements. This solve runs offline. The viewer loads the [generated numbers](src/device/rect-surface.json).

</details>

## Drawing between samples

[Why use separate curves for X and Y?](docs/layout/lens.md) Two icons in p00 show where a single radial lens breaks down. The experiment also checks which half-slot boundaries can be removed without disturbing the drag path.

The watch builds its **6 × 8 motion grid** once from **89 stored numbers**. Every snap lands on a half-column and a whole row where the two grids agree, so releasing the pointer requires no change of formula. The comparison page and error report use `calibrationBubble` to inspect the finer **26 × 15 still grid** at the simulator's original offsets.

On the watch, each interval spans half a column or half a row. Multiply the absolute slot coordinates by two to find the sample coordinates. Interpolate across each neighboring row, then vertically through those results. Repeat for X, Y and R. Restore the signs of X and Y to reflect the result into the original quadrant.

```ts
const { x, y, radius } = watchBubble(column, row)
const screenX = 211 + x
const screenY = 257 + y
```

### One formula for all three quantities

Suppose the pointer is a fraction $t$ of the way from sample $a$ to sample $b$. Straight-line interpolation would change speed abruptly at each sample. A cubic Hermite curve also matches the slope at each end, $m_0$ and $m_1$.

```math
s(t)=t^2(3-2t)
```

```math
H(t)=a+(b-a)s(t)+t(1-t)\big[(1-t)m_0-t m_1\big]
```

At $t=0$ the answer is $a$. At $t=1$ it is $b$. The last term shapes the path in between. To get the slope at a sample, take the difference on its left, $L$, and on its right, $D$.

| Direction                                                          | Slope at the sample                | Effect                                                               |
| ------------------------------------------------------------------ | ---------------------------------- | -------------------------------------------------------------------- |
| Ordinary smooth interpolation                                      | $(L+D)/2$                          | Matches the Catmull–Rom curve through four samples.                  |
| Vertical variation of X and horizontal variation of Y on the watch | $2LD/(L+D)$ if $LD>0$, otherwise 0 | Flattens at a turn so a nearly level section does not overshoot.     |
| Horizontal variation of X at the first half-column on the watch    | $L$                                | Matches the slope at the origin, keeping the first segment straight. |

**Worked example.** Move along the middle row to column 0.75. On the motion grid this is halfway between 0.5 and 1.0. Read the four neighboring radii from left to right.

![A cubic curve between radii 46.51 and 47.27. The four samples are 53.50, 46.51, 47.27 and 40.20 pixels.](docs/layout/hermite-radius.svg)

```text
a = 46.51                 b = 47.27
m₀ = (47.27 − 53.50) / 2 = −3.115
m₁ = (40.20 − 46.51) / 2 = −3.155

H(½) = (a + b) / 2 + (m₀ − m₁) / 8
     = 46.890 + 0.005
     = 46.895 px
```

You can check the full result with `watchBubble(0.75, 0)`. Its horizontal offset is 87.51 px, so the icon is drawn at **(298.51, 257.00)**.

### Why use a second grid during a drag?

A still image tells us where an icon was at one instant. It gives no guarantee about the path between two images. Look at a slot half a column to the right as it travels vertically from row 0 to row 1.

![The fine grid moves the icon 4.52 pixels sideways before bringing it back. The motion grid keeps x between 55.98 and 56.03 pixels.](docs/layout/motion-drift.svg)

The still grid goes from 56.03 to 60.55 and back to 55.98 px. The motion grid uses **56.005 px** at the halfway point, the average of the endpoint offsets. That removes the sideways reversal.

### How 89 values fill 144 grid entries

Store the centers at rows 0, 1, 2, 3 and the boundary at 3.5. Symmetry gives us a zero column for X and a zero row for Y. The radius is zero along the outermost column.

| Quantity | Stored values | Reconstructed entries             |
| -------- | ------------: | --------------------------------- |
| X        |    5 × 5 = 25 | Center column and three half rows |
| Y        |    4 × 6 = 24 | Center row and three half rows    |
| Radius   |    8 × 5 = 40 | Outer column                      |

For each whole row $j$ from 0 to 2, [`halfRows`](src/device/rect-grid.ts) fills the next half row using the same column throughout.

```math
X_{j+1/2}=\min\left(X_j,\frac{X_j+X_{j+1}}{2}\right)
\qquad
Y_{j+1/2}=\frac{-Y_{j-1}+9Y_j+9Y_{j+1}-Y_{j+2}}{16}
```

X can move inward or hold steady. Y uses the smooth Hermite curve above at $t=0.5$, with $Y_{-1}=-Y_1$ and $Y_4=Y_3$. The boundary at 3.5 stays separate because it lies only half a row past 3. The calibration script keeps the measured half-row radii within the range of their neighbors, preserving the rapid shrink near the rim.

### From a pointer to the OLED

[viewer.ts](src/studio/viewer.ts) raycasts the screen and extends the touched triangle's plane across the bezel. [watch-display.ts](src/device/watch-display.ts) converts UV deltas to texture pixels and then to slots. After undoing the texture scale, a horizontal movement of 114 screen pixels adds one column of pan. A vertical movement of 106 adds one row.

On release the nearest **occupied logical slot** becomes the target. Its offset is negated so it ends at the origin. Moving across an empty part of the last row therefore cannot snap to an empty icon.

The resulting positions and sizes are drawn on one canvas texture. Both horizontal centers and radii use the same 0.95 texture compensation. The renderer also measures the opaque area of each atlas tile to account for transparent margins. [iwatch.ts](src/device/iwatch.ts) maps the texture onto the moving screen mesh.

## Error report

**153 visible icons across 13 frames.** All 153 were present in the projection. The other 16 slot observations were hidden in both. Mean center distance was **0.0665 px** and mean absolute radius error was **0.0277 px**.

These numbers measure the **still grid on the same images used to fit it**. They describe the fit to the measured silhouettes. They do not establish accuracy on unseen screens, the moving grid, or the final perspective rendering.

![Mean and maximum errors per frame. The largest center error is 0.333 px in p09 and the largest radius error is 0.343 px in p07.](docs/layout/error-summary.svg)

| Metric in simulator pixels |   Mean | Median | 95th percentile | Maximum |
| -------------------------- | -----: | -----: | --------------: | ------: |
| Center distance            | 0.0665 | 0.0405 |          0.2112 |  0.3332 |
| Absolute radius error      | 0.0277 | 0.0109 |          0.1305 |  0.3435 |

For each visible icon, subtract the measured values from the prediction. Center error is $\sqrt{\Delta x^2 + \Delta y^2}$ and radius error is $|\Delta r|$. Each visible icon has equal weight in the summary. Values are rounded for reporting. The underlying edge measurements are estimates.

- **Largest center error** occurs at [p09](comparison/references/p09.png), slot 3. The measured center is (102.39, 224.61) and the predicted center is (102.057, 224.607). Almost all of the offset is horizontal.
- **Largest radius error** occurs at [p07](comparison/references/p07.png), slot 6. The measured radius is 11.89 px and the prediction is 12.233 px.

### Where the pixels differ

The three panels show **p09**. From left to right they show the simulator, the projected outlines on top of it, and pixels where the two silhouettes disagree. Open the difference image at full size to inspect individual pixels.

<p>
  <a href="comparison/references/p09.png"><img width="32%" src="comparison/references/p09.png" alt="Original simulator frame p09"></a>
  <a href="docs/layout/p09-overlay.png"><img width="32%" src="docs/layout/p09-overlay.png" alt="Cyan projected outlines over p09 with Contacts highlighted in gold"></a>
  <a href="docs/layout/p09-difference.png"><img width="32%" src="docs/layout/p09-difference.png" alt="Pixel differences for p09. Pink pixels occur only in the simulator. Cyan pixels occur only in the projection."></a>
</p>

**Pink** marks 355 simulator-only pixels. **Cyan** marks 135 projection-only pixels. Black means agreement. A fraction of a pixel of displacement can move many points along a circumference across a threshold. That is how p09 can have **490 different pixels** with a maximum center error of just 0.3332 px.

The [comparison page](comparison/main.ts) fills the icon interiors and inspects a two-pixel band on each side of each measured edge. It uses half the local interior brightness, with a minimum threshold of 5 out of 255, and compares that mask with the projected canvas at alpha ≥ 128. Artwork and List View are excluded. Antialiasing can affect these counts.

### Data by frame

[Frame summary CSV](docs/layout/frame-errors.csv) · [All 153 measurements and predictions CSV](docs/layout/icon-errors.csv) · [Slot coordinates](comparison/slots.json)

The detail file includes the signed differences `dx`, `dy` and `dr`. A positive value means rightward, downward or larger respectively. Pink, cyan and total columns count differing pixels. The other errors are distances in pixels.

| Frame                                |   Icons | Center mean | Center max | Radius mean | Radius max |      Pink |      Cyan |     Total |
| ------------------------------------ | ------: | ----------: | ---------: | ----------: | ---------: | --------: | --------: | --------: |
| [p00](comparison/references/p00.png) |      13 |      0.0152 |     0.0224 |      0.0538 |     0.1900 |       347 |        89 |       436 |
| [p01](comparison/references/p01.png) |      13 |      0.0506 |     0.3106 |      0.0554 |     0.2000 |       237 |       114 |       351 |
| [p02](comparison/references/p02.png) |      12 |      0.0480 |     0.1220 |      0.0122 |     0.0379 |       207 |        38 |       245 |
| [p03](comparison/references/p03.png) |      13 |      0.0492 |     0.0958 |      0.0142 |     0.0568 |       217 |        79 |       296 |
| [p04](comparison/references/p04.png) |      12 |      0.0284 |     0.0546 |      0.0221 |     0.1808 |       218 |        35 |       253 |
| [p05](comparison/references/p05.png) |      13 |      0.1446 |     0.3010 |      0.0326 |     0.1964 |       353 |       133 |       486 |
| [p06](comparison/references/p06.png) |      13 |      0.0772 |     0.2302 |      0.0091 |     0.0288 |       280 |       100 |       380 |
| [p07](comparison/references/p07.png) |      13 |      0.0600 |     0.1528 |      0.0430 |     0.3435 |       204 |       126 |       330 |
| [p08](comparison/references/p08.png) |       6 |      0.0904 |     0.1985 |      0.0119 |     0.0242 |       143 |        18 |       161 |
| [p09](comparison/references/p09.png) |      13 |      0.1629 |     0.3332 |      0.0347 |     0.1236 |       355 |       135 |       490 |
| [p10](comparison/references/p10.png) |       9 |      0.0514 |     0.1045 |      0.0184 |     0.0320 |       126 |        52 |       178 |
| [p11](comparison/references/p11.png) |      10 |      0.0639 |     0.1285 |      0.0313 |     0.1410 |       191 |        64 |       255 |
| [p12](comparison/references/p12.png) |      13 |      0.0265 |     0.0514 |      0.0091 |     0.0251 |       199 |        84 |       283 |
| **All**                              | **153** |  **0.0665** | **0.3332** |  **0.0277** | **0.3435** | **3,077** | **1,067** | **4,144** |

## Tune the layout

Change one parameter at a time. Start with [the gesture code](src/device/watch-display.ts) if the grid feels too fast or slow. Change [the calibration](comparison/calibrate.py) only when the shapes or positions need adjustment.

### Drag distance and settling time

| Parameter                                | Default | Example change | Visible effect                                                                          |
| ---------------------------------------- | ------: | -------------- | --------------------------------------------------------------------------------------- |
| [`rectPitch.x`](src/device/rect-grid.ts) |  114 px | 114 → 95       | A 57 px horizontal drag advances 0.60 columns instead of 0.50, before the travel limit. |
| [`rectPitch.y`](src/device/rect-grid.ts) |  106 px | 106 → 132.5    | A 53 px vertical drag advances 0.40 rows instead of 0.50.                               |
| Snap time constant                       |   85 ms | 85 → 45 ms     | The logical grid closes more of the remaining gap per frame.                            |
| Display time constant                    |   32 ms | 32 → 64 ms     | More smoothing, with more lag behind a moving finger.                                   |
| [Fade start](src/device/rect-grid.ts)    | 2.55 px | 2.55 → 3.55 px | A bubble with a raw radius of 3.05 px goes from half radius to invisible.               |

For each frame of duration $\Delta t$, the fraction of the remaining distance covered is $1-\exp(-\Delta t/\tau)$. Use the same units for both times. After one time constant the grid has covered about 63% of the gap.

![Three snap speeds compared over the same 100-unit gap. Rings show the positions after 100 ms for 45, 85 and 150 ms time constants.](docs/layout/snap-speed.svg)

The position filter is applied after the logical snap. The diagram isolates the snap so the two effects can be tuned independently.

### Fit strength and smoothness

The following experiment changes only $\lambda$ in the calibration solve. The pan estimates, seed, measurements and grid spacing stay fixed. Roughness here is the standard deviation of horizontal second differences in the fitted X grid. A lower value means less variation in the step between consecutive samples.

|          λ | Mean center error | Max center error | Mean radius error | X roughness |
| ---------: | ----------------: | ---------------: | ----------------: | ----------: |
|    0.00012 |         0.0236 px |        0.3100 px |         0.0208 px |     3.85 px |
| **0.0012** |     **0.0665 px** |    **0.3332 px** |     **0.0277 px** | **3.46 px** |
|      0.012 |         0.1985 px |        0.8700 px |         0.0553 px |     2.90 px |

Smaller values follow individual measurements more closely. Larger values smooth the corrections, but at 0.012 the worst center error exceeds the test limit of 0.5 px. Check the drag path as well as the static fit before choosing a new value.

## Reproduce the results

After `npm ci`, install the pinned Chromium headless shell. Run the geometry checks and [14 screenshot tests](tests/layout.spec.ts), then regenerate the chart, CSVs and p09 panels.

```sh
npx playwright install chromium --only-shell
npm test
node comparison/report.mjs
```

The report uses the actual projection for the geometry and Chromium for the masks. The published pixel counts were captured with Chromium 160.0.8195.19 at device scale 1. The [geometry checks](comparison/check.mjs) also sweep between frames for clipping, collisions, sudden speed changes and sideways reversals in the center.

- **Rebuild the surface** with `python comparison/calibrate.py` using Python 3.10+ and NumPy. Edit the saved measurements, seed or fitting parameters first. The script overwrites `src/device/rect-surface.json`. Rerun the tests and report afterward.
- **Check screenshots only** with `npm run test:screenshots`. The [baselines](tests/screenshots/) capture the circles for p00–p12 and one diagonal drag. The tests also compare edge colors to catch small shifts that Playwright can classify as antialiasing.
- **Review a change** in `test-results/`. For an intentional change, update just the affected baseline, for example `npm run test:screenshots -- --update-snapshots=all --grep p04`. Inspect the PNG before accepting it. The simulator originals are separate.

<details>
<summary>Press, edit and switch shapes</summary>

- **Press.** Hit testing uses the last painted centers and radii. When candidates overlap, the largest eligible bubble wins. At full press it shrinks by 8% and darkens. Neighbors within 140 pixels move up to eight pixels toward it, with less pull at greater distances.
- **Edit.** Holding an icon for 650 ms enters edit mode. Both faces transition to a uniform staggered grid with a 35-pixel radius, about 81.9 pixels between columns, and 80 between rows. The held icon can lift to 1.5× size. Dragging it across a slot changes the app order and displaced neighbors ease into place. The Digital Crown scrolls the editor and a click finishes editing.
- **Switch shapes.** The viewer records the current painted positions and radii, converts horizontal offsets to the new face's pixel pitch, and blends toward the new layout over 320 ms using smoothstep. The metal case and OLED mesh morph over the same interval. A centered icon stays anchored. A corner icon starts with its current clearance and gradually adopts the circular rim, avoiding a first-frame jump. Switching back midway starts from the visible frame.

</details>

## Credits

- Kudos to **Sab1e** for explaining how the Apple Watch bubble grid works. The menu adapts the staggered layout, edge scaling, and press feedback from [Recreating the Apple Watch Bubble Component in LVGL](https://lvgl.io/blog/tutorial-recreating-apple-watch-bubble-component).
- Thanks to **LunaRende** for the watch model used in the 3D viewer. [Apple Watch Ultra 3 on CGTrader](https://www.cgtrader.com/free-3d-models/electronics/phone/apple-watch-ultra-3)
