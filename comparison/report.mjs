import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const directory = new URL('../docs/layout/', import.meta.url)
const load = async (name) => JSON.parse(await readFile(new URL(name + '.json', import.meta.url)))
const frames = await load('frames')
const slots = await load('slots')
const mean = (values) => values.reduce((sum, n) => sum + n, 0) / values.length
const fixed = (n) => n.toFixed(6)
const csv = (name, rows) =>
  writeFile(new URL(name + '.csv', directory), rows.map((row) => row.join(',')).join('\n') + '\n')
const details = [
  [
    'frame',
    'slot',
    'column',
    'row',
    'pan_x',
    'pan_y',
    'ref_x',
    'ref_y',
    'ref_radius',
    'pred_x',
    'pred_y',
    'pred_radius',
    'dx',
    'dy',
    'dr',
    'center_error',
    'radius_error',
  ],
]
const summary = [
  [
    'frame',
    'icons',
    'mean_center',
    'max_center',
    'mean_radius',
    'max_radius',
    'simulator_only',
    'projection_only',
    'different_pixels',
  ],
]
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const page = await browser.newPage({
    viewport: { width: 1802, height: 1000 },
    deviceScaleFactor: 1,
  })
  await page.goto(server.resolvedUrls.local[0] + 'comparison/')
  const { calibrationBubble } = await server.ssrLoadModule('/src/device/rect-grid.ts')
  for (const { name, pan, circles } of frames) {
    const center = [],
      radius = []
    slots.forEach(([u, v], i) => {
      const p = calibrationBubble(u + pan[0], v + pan[1])
      const ref = circles[i]
      assert.equal(p.radius > 0, Boolean(ref), name + ' slot ' + i)
      if (!ref) return
      const predicted = [p.x + 211, p.y + 257, p.radius]
      const [dx, dy, dr] = predicted.map((n, j) => n - ref[j])
      center.push(Math.hypot(dx, dy))
      radius.push(Math.abs(dr))
      details.push([
        name,
        i,
        u,
        v,
        ...pan,
        ...ref,
        ...[...predicted, dx, dy, dr, center.at(-1), radius.at(-1)].map(fixed),
      ])
    })
    await page.getByRole('button', { name, exact: true }).click()
    await page.waitForSelector('#circles[data-frame="' + name + '"]')
    const counts = await page.locator('#difference').evaluate((canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      let pink = 0,
        cyan = 0
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue
        if (data[i] === 255) pink++
        else cyan++
      }
      return [pink, cyan, pink + cyan]
    })
    if (name === 'p09') {
      for (const id of ['overlay', 'difference']) {
        const png = await page.locator('#' + id).evaluate((c) => {
          const copy = document.createElement('canvas')
          copy.width = c.width
          copy.height = c.height
          const ctx = copy.getContext('2d', { alpha: false })
          ctx.drawImage(c, 0, 0)
          return copy.toDataURL().split(',')[1]
        })
        await writeFile(new URL(name + '-' + id + '.png', directory), Buffer.from(png, 'base64'))
      }
    }
    summary.push([
      name,
      center.length,
      ...[mean(center), Math.max(...center), mean(radius), Math.max(...radius)].map(fixed),
      ...counts,
    ])
  }
  await csv('icon-errors', details)
  await csv('frame-errors', summary)
  await writeFile(new URL('error-summary.svg', directory), errorChart(summary.slice(1)))
  console.log('Chromium', browser.version())
} finally {
  await browser?.close()
  await server.close()
}

function errorChart(rows) {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="570" viewBox="0 0 960 570" role="img" aria-labelledby="title desc">',
    '<title id="title">Center and radius errors by frame</title>',
    '<desc id="desc">Each bar shows the mean. The dot marks the largest absolute error. Both axes run from zero to 0.4 pixels.</desc>',
    '<rect width="960" height="570" rx="20" fill="#101c2b"/>',
    '<style>text{font:16px system-ui,sans-serif;fill:#bdd0df;font-variant-numeric:tabular-nums}.head{font-size:20px;font-weight:600;fill:white}</style>',
  ]
  const label = (x, y, text, cls = '') =>
    svg.push(`<text x="${x}" y="${y}" class="${cls}">${text}</text>`)
  label(28, 40, 'Frame', 'head')
  for (const [start, channel, color, title] of [
    [114, 2, '#64e6ce', 'Center distance'],
    [544, 4, '#ffcc68', 'Absolute radius error'],
  ]) {
    label(start, 40, title + '  /  px', 'head')
    for (let i = 0; i <= 4; i++) {
      const x = start + i * 80
      label(x - 6, 73, i === 0 ? '0' : (i / 10).toFixed(1))
      svg.push(`<path d="M${x} 84v418" stroke="#304457"/>`)
    }
    rows.forEach((row, i) => {
      const y = 102 + 32 * i
      if (channel === 2) label(28, y + 5, row[0])
      const avg = Number(row[channel]),
        max = Number(row[channel + 1])
      svg.push(
        `<g fill="${color}"><path d="M${start} ${y}h${max * 800}" stroke="${color}" stroke-opacity=".65" stroke-width="2"/><rect x="${start}" y="${y - 6}" width="${avg * 800}" height="12" rx="3"/><circle cx="${start + max * 800}" cy="${y}" r="5"/></g>`,
      )
      label(start + max * 800 + 12, y + 5, max.toFixed(3))
    })
  }
  svg.push(
    '<rect x="28" y="533" width="32" height="10" rx="3" fill="#d0deeb"/><circle cx="272" cy="538" r="5" fill="#d0deeb"/>',
  )
  label(72, 544, 'Mean across icons')
  label(285, 544, 'Largest error in frame')
  label(
    610,
    544,
    `${rows.length} frames   /   ${rows.reduce((n, row) => n + row[1], 0)} visible icons`,
  )
  return svg.join('\n') + '\n</svg>\n'
}
