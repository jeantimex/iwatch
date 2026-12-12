import { readFileSync } from 'node:fs'
import { expect, test, type Locator } from '@playwright/test'
import { PNG } from 'pngjs'

async function checkCircles(circles: Locator, name: string) {
  const image = await circles.screenshot()
  const file = name + '.png'
  expect(image).toMatchSnapshot(file, { threshold: 0.02, maxDiffPixels: 0 })

  // Playwright can classify a one-pixel shift as antialiasing. Check the
  // edge pixels too, allowing a small amount of channel rounding.
  const expected = PNG.sync.read(readFileSync(test.info().snapshotPath(file)))
  const actual = PNG.sync.read(image)
  const diff = new PNG({ width: actual.width, height: actual.height })
  let changed = 0
  for (let i = 0; i < actual.data.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      if (Math.abs(actual.data[i + channel] - expected.data[i + channel]) <= 8) continue
      changed++
      diff.data[i] = diff.data[i + 3] = 255
      break
    }
  }
  if (changed) {
    await test.info().attach('actual', { body: image, contentType: 'image/png' })
    await test.info().attach('edge-diff', { body: PNG.sync.write(diff), contentType: 'image/png' })
  }
  expect(changed, 'Changed edge pixels').toBe(0)
}

// Keep the expected positions independent of the page's list of available frames.
for (let i = 0; i < 13; i++) {
  const name = 'p' + String(i).padStart(2, '0')
  test(`Projected circles at ${name}`, async ({ page }) => {
    await page.goto('/comparison/')
    await page.getByRole('button', { name, exact: true }).click()
    const circles = page.locator('#circles')
    await expect(circles).toHaveAttribute('data-frame', name)
    await expect(circles).toHaveCSS('width', '422px')
    await expect(circles).toHaveCSS('height', '514px')
    await checkCircles(circles, name)
  })
}

test('Between slots during a diagonal drag', async ({ page }) => {
  await page.goto('/comparison/')
  const circles = page.locator('#circles')
  await expect(circles).toHaveAttribute('data-frame', 'p00')
  await circles.hover()
  const box = (await circles.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(box.x + 211 + 36, box.y + 257 + 24, { steps: 12 })
  await expect(page.locator('#contact')).not.toContainText('211.0')
  await checkCircles(circles, 'drag')
  await page.mouse.up()
})
