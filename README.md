# iWatch 3D

Explore the Apple Watch Ultra 3 and Series 8 in an interactive Three.js viewer. Choose a watch under the title to switch models. The Series 8 has a curved rectangular display and a woven Sport Loop in Midnight, Starlight, or Red. Both watches also offer an animated custom round case. Drag the case to rotate the watch, or drag the display to scroll through the app grid. Roll the mouse wheel over the Digital Crown or drag the crown vertically to browse the grid one row at a time. Hold an icon to rearrange the menu, then click the Digital Crown to finish. [Open the live demo](https://jeantimex.github.io/iwatch/)

<p>
  <img src="docs/rectangular-watch-dark.png" width="49%" alt="Rectangular watch with an orange band and the app grid visible in the dark studio">
  <img src="docs/round-watch-light.png" width="49%" alt="Round watch with a navy band and the app grid visible in the light studio">
</p>

## How HTML-in-Canvas draws the watch screen

Both models run the same watch UI in a **576 × 576 logical space**. Each app icon is a reusable HTML button. The grid moves and scales its 96 × 96 CSS pixel box with a single transform. Calendar renders its date as text, and Clock renders its hands as HTML elements. The face picker and editor use the same drawing surface. [HTML components](src/device/watch-html.ts) · [Screen styles](src/device/watch-screen.css)

When the layout changes, the UI calls `requestPaint()` on its drawable canvas. In the browser's paint event, `drawElementImage()` copies the HTML subtree into the canvas. Three.js then uploads that canvas as the OLED texture. The bitmap switches between **576 × 576 and 1152 × 1152** according to the projected pixel density. Zooming in can therefore reveal finer detail while the icons keep their logical positions. [Display renderer](src/device/watch-display.ts)

During a rectangle-to-round transition, the mesh updates its texture coordinates as the bezel moves. The renderer keeps the previous bitmap at its original physical scale until the browser paints the new layout. This keeps the center icon steady while the outer icons move toward the new boundary. [Watch mesh](src/device/iwatch.ts) · [Circular grid](src/device/round-grid.ts)

**Inspect an icon.** Open the demo in a browser with native HTML-in-Canvas support. Activate the Chrome DevTools element picker and click Calendar on the watch. It selects `button[data-app="Calendar"]`. Edit its background color in Styles to see the change on the OLED. The viewer projects the DOM through the same camera as the watch, so picking follows the display when you rotate it. [Viewer and hit testing](src/studio/viewer.ts)

## How the bubble grid works

Follow Calendar, the gold circle in the diagrams. With the menu at rest, Calendar sits at the center and has a radius of **45.4 pixels**. Drag the menu one column to the right and Calendar gets smaller while its left neighbor grows into focus. Each app keeps its place in the list. Its distance from the center of the **face** determines where and how large it appears. All distances below are logical display pixels.

### Place the slots on a honeycomb

The default menu has 31 apps in seven rows, alternating between four and five slots. Each row is centered independently. With zero-based row and column indices, the logical center of a slot is

```text
x = (column − (slotsInRow − 1) / 2) × 92
y = (row − 3) × 80
```

![Four-slot and five-slot rows sharing a centerline, with horizontal pitch 92 px and vertical pitch 80 px.](docs/layout/staggered-slots.svg)

The five-slot middle row has x coordinates −184, −92, 0, 92, and 184. The four-slot row above it has centers at −138, −46, 46, and 138. That 46-pixel stagger puts each circle in the gap between two circles in the next row. The diagonal neighbor distance is about 92.3 pixels, almost exactly the horizontal spacing.

### Bend the grid around the center

![Animated colored circles show three straight, evenly sized rows bending around Calendar. Calendar grows in place, nearby circles spread outward, and the outer circles shrink and gather inward.](docs/layout/focus-bend.svg)

The animation blends the logical slots into their painted positions so you can see the deformation. During browsing, the viewer adds the drag offset to every slot and computes that painted layout for the current frame. The bend comes from three calculations.

1. **Grow the focused circle.** Start with a 40-pixel radius. Let `s` measure distance from the face center in units of the face boundary. The magnification is `1 + 0.135 × exp(−12s²) × w`, where `w = 1 − smoothstep(0.45, 1, s)`. At the center, both weights equal one, so the radius is `40 × 1.135 = 45.4`. Halfway to the boundary, the exponential is already down to about 0.05. The center boost extends smoothly to nearby icons as they move.
2. **Make space around it.** The center of each bubble receives an outward displacement proportional to its position vector. The multiplier added to that vector is `0.12 × exp(−d² / (2 × 92²)) × w`, where `d` is its distance in pixels at this stage. The origin stays fixed. A neighbor one column to the right moves from x = 92 to about 98.7 on the rectangle. In the rows above and below, both coordinates change. Bubbles near the middle of a row shift vertically more than those farther across it, giving the row its slight arc.
3. **Gather the outer circles inward.** Near the rim, the face-specific rules compress the spacing and taper the radius. On the rectangle, a small additional radius boost peaks at 5.5% on the vertical centerline, 160 pixels above or below the focus. It accentuates those rows and fades toward their sides. The circle uses the same central magnification and outward spread, with a radial rule for its entire rim.

![Worked rectangular example. Three slots at x = 0, 92 and 184 end up at x = 0, 98.7 and 162.8 with radii 45.4, 40.5 and 19.9 pixels.](docs/layout/focus-profile.svg)

The last two circles show why both size and position matter. The inner neighbor moves **out** by 6.7 pixels to clear Calendar. The outer neighbor moves **in** by 21.2 pixels as its radius falls to 19.9. These are settled values from the default grid, including the clearance check.

### Follow the boundary of each face

![The same colored grid moves horizontally, vertically, and along both diagonals on a rounded rectangle and a circle. The gold Calendar icon returns to center after each drag.](docs/layout/face-boundaries.svg)

Follow the gold circle through four drags of equal length. On the circular face it reaches the same size at the end of each drag. On the rectangle, look at the outer circles during a diagonal drag: their spacing changes as they approach a rounded corner.

**Rounded rectangle.** The rectangular layout uses a 414 × 505 reference area. The edge calculation first measures how far an icon lies beyond a central rounded rectangle with half-extents of 120 and 150 pixels and a corner radius of 50. The excess distance, eased near the core boundary, becomes a fringe factor from zero to one over the next 120 pixels. The base radius is multiplied by `1 − 0.94 × fringe`. The algorithm also compresses the x and y excess separately and adds a small inward pull, directed diagonally in the corners.

After that compaction, a second distance controls the center magnification and spread. It follows a superellipse, whose relatively flat sides and rounded corners approximate the display outline.

```text
s = ((x / 207)⁴ + (y / 252.5)⁴)^(1/4)
```

**Circle.** Here `s` is ordinary radial distance divided by the display radius. The viewer applies the center spread first. Then it measures the resulting distance `d`. Inside 110 pixels, the circular edge rule leaves the bubble alone. Beyond that core, it keeps the direction and remaps both the distance and the radius. The usable rim `R` sits two pixels inside the physical circle.

```text
F             = R − 110
t             = clamp((d − 110) / (2F), 0, 1)
newDistance   = 110 + F × t × (2 − t)
newRadius     = min(radius × (1 − 3t² + 2t³), R − newDistance)
```

At the core boundary the center still moves at full speed. Halfway through the taper (`t = 0.5`), it has traveled three quarters of the available fringe and its radius is at most half its incoming value. At `t = 1`, the center reaches the usable rim and the radius reaches zero. A bubble approaching at 45° follows exactly the same curve as one moving straight up.

**Resolve clearance.** After either shape has placed the bubbles, the viewer checks larger ones first. On the rectangle this pass applies to bubbles past x = ±120 at the sides. On the circle it applies outside the radial core. A smaller bubble can use at most the distance to a larger neighbor's center minus that neighbor's radius and a two-pixel gap. The rectangle accounts for the painted icon's 0.95 horizontal aspect when measuring distance. The last few pixels of radius taper away, so a nearly invisible icon can disappear continuously.

### Drag, release, and snap

A raycast finds the touched triangle on the 3D screen. Its UV coordinates locate the touch on the canvas. During a drag, the viewer extends that triangle's plane so movement continues across the bezel. UV deltas become pixel deltas using the texture dimensions and repeat factors. Dragging beyond the grid's travel limit gives diminishing movement.

![Animated snap example. At release a teal slot is 34 pixels left of center and Calendar is 58 pixels right. The whole grid moves right until teal reaches the center.](docs/layout/release-snap.svg)

On release, the viewer finds the **occupied logical slot** closest to the origin after adding the current offset. Its negated slot coordinates become the target offset for both axes. In the example, the offset is +58 and the nearest slot starts at −92, so the target is +92. This also works when the last row is only partly occupied. For a frame lasting `dt` seconds, the offset closes `1 − exp(−dt / 0.085)` of the remaining gap. A separate 32 ms time constant smooths the painted positions and radii as neighbor clearance changes.

### Press, edit, and switch shapes

- **Press.** Hit testing uses the last painted centers and radii. When candidates overlap, the largest eligible bubble wins. At full press it shrinks by 8% and darkens. Neighbors within 140 pixels move up to eight pixels toward it, with less pull at greater distances.
- **Edit.** Holding an icon for 650 ms enters edit mode. Both faces transition to a uniform staggered grid with a 35-pixel radius, about 81.9 pixels between columns, and 80 between rows. The held icon can lift to 1.5× size. Dragging it across a slot changes the app order and displaced neighbors ease into place. The Digital Crown scrolls the editor and a click finishes editing.
- **Switch shapes.** The viewer records the current painted positions and radii, converts horizontal offsets to the new face's pixel pitch, and blends toward the new layout over 320 ms using smoothstep. The metal case and OLED mesh morph over the same interval. A centered icon stays anchored. A corner icon starts with its current clearance and gradually adopts the circular rim, avoiding a first-frame jump. Switching back midway starts from the visible frame.

## Credits

- Kudos to **Sab1e** for explaining how the Apple Watch bubble grid works. The menu adapts the staggered layout, edge scaling, and press feedback from [Recreating the Apple Watch Bubble Component in LVGL](https://lvgl.io/blog/tutorial-recreating-apple-watch-bubble-component).
- Thanks to **LunaRende** for the watch model used in the 3D viewer. [Apple Watch Ultra 3 on CGTrader](https://www.cgtrader.com/free-3d-models/electronics/phone/apple-watch-ultra-3)

## Run locally

```sh
npm ci
npm run dev
```
