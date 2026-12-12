# iWatch 3D

Explore the Apple Watch Ultra 3 and Series 8 in an interactive Three.js viewer. Choose a watch under the title to switch models. The Series 8 has a curved rectangular display and a woven Sport Loop in Midnight, Starlight, or Red. Both watches also offer an animated custom round case. Drag the case to rotate the watch, or drag the display to scroll through the app grid. Roll the mouse wheel over the Digital Crown or drag the crown vertically to browse the grid one row at a time. Hold an icon to rearrange the menu, then click the Digital Crown to finish. [Open the live demo](https://jeantimex.github.io/iwatch/)

<p>
  <img src="docs/rectangular-watch-dark.png" width="49%" alt="Rectangular watch with an orange band and the app grid visible in the dark studio">
  <img src="docs/round-watch-light.png" width="49%" alt="Round watch with a navy band and the app grid visible in the light studio">
</p>

## How the bubble grid works

The viewer starts with a flat honeycomb. The default menu has seven alternating four- and five-icon rows plus Clock on a partial eighth row. Each row is centered, so adjacent rows are half a column apart. Calendar starts in the center.

### From slots to screen pixels

For a slot in column `c` of row `r` (both zero-based), the input to [rectBubble](src/device/rect-grid.ts) is

```text
column = c - (slotsInRow - 1) / 2 + horizontalPan
row    = r - 3 + verticalPan
```

Pan is in columns and rows. The gesture code stores these in logical units of 92 and 80 respectively. The projection returns the horizontal and vertical displacement from screen center and the radius in 422 ? 514 simulator pixels.

| Slot relative to focus | Screen center | Radius  |
| ---------------------- | ------------- | ------- |
| (0, 0)                 | (211, 257)    | 53.5 px |
| (1, 0)                 | (329, 257)    | 47.3 px |
| (0.5, ?1)              | (267, 152)    | 46.5 px |
| (1.5, ?1)              | (371, 162)    | 40.1 px |

Notice how the last two icons share a logical row but their screen heights differ by 10 pixels. The bend depends on both coordinates. To represent it, the viewer stores one quadrant of [three smooth surfaces](src/device/rect-surface.json) for horizontal position, vertical position and radius. Each sample is a tenth of a column and a quarter of a row apart. Catmull-Rom interpolation blends the nearest four values along each axis. Mirroring gives the other three quadrants. Small circles fade down to zero near the rim.

[Watch display](src/device/watch-display.ts) converts those screen pixels to texture coordinates, accounting for the rectangular OLED's horizontal scale and transparent margins around the icon artwork. The custom circular face keeps a separate [radial projection](src/device/round-grid.ts).

### Compare with the simulator

Run `npm run dev` and open `/comparison/` on the local Vite server. Select p00 through p12 with the arrow keys, drag the circles, and adjust the overlay fill. Contacts is gold. The test page uses the simulator's 13 slots and omits List View. The watch uses the same projection with its own apps and saved ordering. The reference screenshots stay out of the production build.

Click the pixel difference map to zoom 4× around a point. Pink marks simulator-only pixels and cyan marks projected-only pixels. The map fills the icon interiors and samples the screenshot within two pixels of each measured edge. It compares half the local interior brightness against the screenshot edge and 50% alpha against the rendered circles. Antialiasing can cause differences even when the fitted centers and radii agree.

Run `node comparison/check.mjs` to compare visibility, center distance and absolute radius error for every measured icon and to check bounds and neighbor clearance between frames. These are calibration errors on the supplied screenshots. They do not establish the exact watchOS formula or measure the 3D renderer.

The [calibration inputs](comparison/frames.json) contain measured circle centers and radii, with nulls for hidden icons. Each frame has one estimated pan vector relative to Contacts at (0, 0). The measurements come from the outer silhouette of each icon, sampling the half-intensity edge along radial lines. Pan and a coarse [half-slot surface](comparison/seed.json) were fitted jointly by least squares, then refined against the measurements. The coarse surface guides interpolation where there are few samples.

To adjust the projection, edit the measurements or seed and run `python comparison/calibrate.py` with NumPy installed. This regenerates the surface using smooth local corrections, with the saved pan values held fixed. Rerun the checks and inspect the overlays. Only the generated surface is needed at runtime.

### Screenshot tests

After `npm ci`, install the pinned Chromium headless shell once with `npx playwright install chromium --only-shell`. Run `npm test` for the geometry checks, motion sweep and screenshots, or `npm run test:screenshots` for screenshots alone.

The tests capture the projected circles at 422 × 514 for all 13 calibration frames and a diagonal drag. The PNGs in `tests/screenshots/` record the expected rendering. The simulator originals in `comparison/references/` stay separate. The extra RGB check catches one-pixel shifts that Playwright can classify as antialiasing.

Review failures in `test-results/`. For an intentional change, regenerate only the affected baseline, for example `npm run test:screenshots -- --update-snapshots=all --grep p04`. Inspect the updated PNG before accepting it.

### Drag, release, and snap

During drags, crown travel and snapping, the viewer follows the calibrated half columns and whole rows. It reconstructs the intermediate rows and limits the slope across the drag to prevent side-to-side wobble. The movement test checks that the bend stays inward across the central three columns and four rows. Small icons can still fan out at the rim.

Every snap destination coincides with a sample, so the settled positions stay unchanged. Intermediate moving positions can differ from the static calibration frames. On the comparison page a drag can start between slots, so the initial difference fades out over the first half slot.

A raycast finds the touched triangle on the 3D screen. Its UV coordinates locate the touch on the canvas. During a drag, the viewer extends that triangle's plane so movement continues across the bezel. UV deltas become pixel deltas using the texture dimensions and repeat factors. Dragging beyond the grid's travel limit gives diminishing movement.

![Animated snap example. At release a teal slot is 34 pixels left of center and Calendar is 58 pixels right. The whole grid moves right until teal reaches the center.](docs/layout/release-snap.svg)

On release, the viewer finds the **occupied logical slot** closest to the origin after adding the current offset. Its negated slot coordinates become the target offset for both axes. In the example, the offset is +58 and the nearest slot starts at −92, so the target is +92. This also works when the last row is only partly occupied. For a frame lasting `dt` seconds, the offset closes `1 − exp(−dt / 0.085)` of the remaining gap. A separate 32 ms time constant smooths the painted positions and radii as the menu moves.

### Press, edit, and switch shapes

- **Press.** Hit testing uses the last painted centers and radii. When candidates overlap, the largest eligible bubble wins. At full press it shrinks by 8% and darkens. Neighbors within 140 pixels move up to eight pixels toward it, with less pull at greater distances.
- **Edit.** Holding an icon for 650 ms enters edit mode. Both faces transition to a uniform staggered grid with a 35-pixel radius, about 81.9 pixels between columns, and 80 between rows. The held icon can lift to 1.5× size. Dragging it across a slot changes the app order and displaced neighbors ease into place. The Digital Crown scrolls the editor and a click finishes editing.
- **Switch shapes.** The viewer records the current painted positions and radii, converts horizontal offsets to the new face's pixel pitch, and blends toward the new layout over 320 ms using smoothstep. The metal case and OLED mesh morph over the same interval. A centered icon stays anchored. A corner icon starts with its current clearance and gradually adopts the circular rim, avoiding a first-frame jump. Switching back midway starts from the visible frame.

The grid is drawn on one canvas texture. The 3D viewer projects it onto the OLED and updates the UVs as the case morphs. You can trace each stage in the [display layout and gestures](src/device/watch-display.ts), [circular edge mapping](src/device/round-grid.ts), [menu editor](src/device/menu-editor.ts), and [watch mesh and screen projection](src/device/iwatch.ts).

## Credits

- Kudos to **Sab1e** for explaining how the Apple Watch bubble grid works. The menu adapts the staggered layout, edge scaling, and press feedback from [Recreating the Apple Watch Bubble Component in LVGL](https://lvgl.io/blog/tutorial-recreating-apple-watch-bubble-component).
- Thanks to **LunaRende** for the watch model used in the 3D viewer. [Apple Watch Ultra 3 on CGTrader](https://www.cgtrader.com/free-3d-models/electronics/phone/apple-watch-ultra-3)

## Run locally

```sh
npm ci
npm run dev
```
