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

### 1. Place the first row

The 422 × 514 screen has its center at (211, 257). Start with a radius of 40 pixels and place the two neighbors one column away. For this flat sketch, use the nominal drag pitch of 114 pixels horizontally and 106 vertically.

```text
left neighbor      Contacts       right neighbor
(97, 257)          (211, 257)     (325, 257)
211 − 114          211            211 + 114
```

### 2. Turn rows into a honeycomb

Slide the upper row sideways. At zero offset, the mint circle sits directly above the gold one. At half a column, it is equally far from both lower circles. This is the stagger that gives the grid its shape.

![Three examples shift the upper row by 0, 28.5 and 57 pixels while the lower row stays fixed.](docs/layout/stagger-effect.svg)

The code gets this offset by centering each row independently. Number rows and columns from zero. A four-icon row lands at −1.5, −0.5, 0.5 and 1.5 columns. A five-icon row lands at −2, −1, 0, 1 and 2.

```text
u = column − (iconsInRow − 1) / 2 + panX
v = row − focusRow + panY
```

Here `u` and `v` count **slots**, with positive directions right and down. The watch starts with `focusRow = 3`. Its gesture code stores a column as 92 logical units and a row as 80. The [comparison slots](comparison/slots.json) already use Contacts as their origin because the simulator shows only part of the menu.

### 3. Bend the rows and resize the icons

Look at the four icons directly above Contacts in [p00](comparison/references/p00.png). A flat grid would put all four centers at the same height. The measured inner pair sits at **y = 152** and the outer pair at **y = 162**. Moving sideways changes the vertical position as well as the radius.

![The inner two icons are 10 pixels higher and about 6.4 pixels larger in radius than the outer two. Dashed circles show a flat grid for comparison.](docs/layout/bend-row.svg)

A single scale factor cannot explain that row. We need three functions of **both** coordinates. [`rectBubble(u, v)`](src/device/rect-grid.ts) returns two offsets from the display center and a radius. On a 422 × 514 screenshot, the conversion to screen pixels is

```text
screenX = 211 + X(u, v)
screenY = 257 + Y(u, v)
radius  = R(u, v)
```

We assume mirror symmetry. Reflecting a slot left to right changes the sign of X, while Y and R stay the same. Reflecting top to bottom changes the sign of Y. That lets us store one quadrant, spanning 2.5 columns and 3.5 rows.

### 4. Move the whole grid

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
4. Taper the radius to zero at the outer boundary. Save the **still** grid and derive a smoother **motion** grid for dragging.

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

At runtime, [rect-grid.ts](src/device/rect-grid.ts) chooses a profile and looks up the surrounding samples. The still grid has 10 intervals per column and 4 per row. The motion grid has 2 per column and 2 per row. For either grid, interpolate across the neighboring rows first, then vertically through those results. Repeat for X, Y and R.

```ts
const { x, y, radius } = rectBubble(column, row, moving)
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

| Direction                                                             | Slope at the sample                | Effect                                                           |
| --------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| Ordinary smooth interpolation                                         | $(L+D)/2$                          | Matches the Catmull–Rom curve through four samples.              |
| Vertical variation of X and horizontal variation of Y during movement | $2LD/(L+D)$ if $LD>0$, otherwise 0 | Flattens at a turn so a nearly level section does not overshoot. |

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

You can check the full result with `rectBubble(0.75, 0, true)`. Its horizontal offset is 87.51 px, so the icon is drawn at **(298.51, 257.00)**.

### Why use a second grid during a drag?

A still image tells us where an icon was at one instant. It gives no guarantee about the path between two images. Look at a slot half a column to the right as it travels vertically from row 0 to row 1.

![The fine grid moves the icon 4.52 pixels sideways before bringing it back. The motion grid keeps x between 55.98 and 56.03 pixels.](docs/layout/motion-drift.svg)

The still grid goes from 56.03 to 60.55 and back to 55.98 px. The motion grid uses **56.005 px** at the halfway point, the average of the endpoint offsets. That removes the sideways reversal.

Every snap lands on a half column and a whole row. The calibration script keeps these anchors unchanged. Between rows it limits outward drift, computes the vertical midpoint with cubic weights `(−1, 9, 9, −1) / 16`, and clamps the intermediate radius between its neighbors. The innermost half column stays straight. Small icons can still fan out near the rim.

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
