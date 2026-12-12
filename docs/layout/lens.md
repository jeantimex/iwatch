# How simple can the watch projection be?

The watch uses one cubic interpolation rule for three quantities. X and Y can bend independently, and the radius can shrink without moving the center. The [implementation](../../src/device/rect-grid.ts) stores 89 values for one quadrant. The following experiments explain why we kept that structure.

## A two-icon test for a radial lens

Look at the two icons above and to the right of the center in [p00](../../comparison/references/p00.png). Subtract the screen center $(211,257)$ from their [measured positions](../../comparison/frames.json).

| Logical slot | Center offset in pixels |
| ------------ | ----------------------- |
| $(0.5,-1)$   | $P=(56,-105)$           |
| $(1,-2)$     | $Q=(104.99,-190.01)$    |

The second slot is twice the first. A centered radial lens multiplies both coordinates by the same distance-dependent factor. Even with different horizontal and vertical pitches, points on one ray must stay on one ray. These two measured offsets point in slightly different directions.

The best line through the origin balances the two perpendicular errors. Its direction is $P+Q$, so the smallest possible **worst** center error for this pair is

$$
\frac{|P_x Q_y-P_y Q_x|}{\|P+Q\|} = 1.14\ \mathrm{px}.
$$

That already exceeds the 0.5 px calibration tolerance. Changing the radial polynomial or adding more terms cannot rotate one point relative to the other. This argument applies to a centered lens with a common scale factor. It leaves room for a lens with two independent axes.

## What if each axis gets its own lens?

For this test the target was the existing **watch drag path**. We sampled the positive quadrant from 0 to 2.5 columns and 0 to 3.5 rows every 0.025 slot. We fitted on a 0.1-slot grid (936 points) and evaluated the other 13,305 points. Center errors use the 10,342 visible validation positions. Radius errors include hidden positions, clamping negative predictions to zero.

| Candidate              | Coefficients | Mean center error | Max center error | Mean radius error | Max radius error |
| ---------------------- | -----------: | ----------------: | ---------------: | ----------------: | ---------------: |
| Arctangent lens        |           12 |              3.38 |            12.59 |              4.35 |            13.31 |
| Division lens          |           15 |              3.24 |            11.84 |              3.11 |            10.74 |
| Rational lens          |           18 |              3.06 |            11.98 |              4.32 |            13.41 |
| Bicubic Bézier surface |           48 |              0.86 |             3.49 |              0.89 |             6.35 |
| Cubic B-splines, 5 × 5 |           75 |              0.71 |             2.81 |              0.64 |             4.09 |
| Cosine series, 5 × 5   |           75 |              0.49 |             2.62 |              0.59 |             3.85 |

All errors are in pixels. Each candidate predicts $X=xF_x$, $Y=yF_y$ and $R=F_r$ with separate coefficients. Here $x$ and $y$ are absolute slot coordinates divided by 2.5 and 3.5 respectively. Set $u=x^2$, $v=y^2$ and $q=cu+dv$.

| Lens       | Form of each fitted field                              |
| ---------- | ------------------------------------------------------ |
| Arctangent | $a+b\arctan(\sqrt q)/\sqrt q$ with limit $a+b$ at zero |
| Division   | $a+b/(1+q+e(u+v)^2)$                                   |
| Rational   | $a+b(1+eu+fv)/(1+q)$                                   |

The lens fits used nonlinear least squares with $c,d\geq0$. The other fits used linear least squares on products of one-dimensional basis functions. The Bézier candidate used powers 0 through 3 of $u,v$, equivalent to a cubic Bernstein basis in those variables. The splines used a single interior knot at 0.5 on each normalized axis. The cosine terms were $\cos(i\pi x)\cos(j\pi y)$ with indices 0 through 4.

## Can adjacent pieces share one cubic?

Remove one half-slot boundary at a time. Keep the positions and tangents at both ends of the resulting one-slot interval. Those four constraints determine a unique cubic for each coordinate. Compare it to the original path every 0.025 slot along each grid line, counting visible centers only.

| Removed boundary               |  0.5 |    1 |  1.5 |    2 |  2.5 |    3 |
| ------------------------------ | ---: | ---: | ---: | ---: | ---: | ---: |
| Column, max center shift in px | 4.32 | 5.30 | 3.95 | 4.46 |    — |    — |
| Row, max center shift in px    | 0.88 | 1.91 | 1.01 | 2.24 | 3.67 | 6.31 |

Even the smallest change exceeds half a pixel. This rules out a local merge with fixed endpoint tangents. It does not prove that 89 is the fewest possible coefficients for every model, or establish which algorithm Apple uses.
