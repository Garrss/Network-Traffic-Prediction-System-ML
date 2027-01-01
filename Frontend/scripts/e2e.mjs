import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0, proxy: { '/api': 'http://127.0.0.1:8041' } },
})
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(10000)
  const failures = []
  const assets = []
  page.on('pageerror', e => failures.push(e.message))
  page.on('response', r => {
    if (r.status() >= 400) failures.push(r.url())
    if (r.url().includes('/assets/predict-')) assets.push(r.url())
  })
  const click = (name, role = 'button') => page.getByRole(role, { name, exact: true }).click()
  await page.goto(server.resolvedUrls.local[0])
  await click('Automatic prediction')
  await page.getByRole('button', { name: 'Create schedule' }).waitFor()
  await click('Close')
  await click('Open in Playground', 'link')
  await click('Edit selection')
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('8')
  await page.getByLabel('Target date').fill('2024-06-04')
  await page.getByLabel('Hour · UTC').selectOption('22:00')
  await click('Apply selection')
  await page.getByRole('alert').filter({hasText:'Missing weekly lag'}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Run Inference'}).count(),0)
  await click('Edit selection')
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('241')
  await page.getByLabel('Target date').fill('2024-07-10')
  await page.getByLabel('Hour · UTC').selectOption('12:00')
  await click('Apply selection')
  const forecast = page.waitForResponse(r => r.url().endsWith('/inference/historical'))
  await click('Run Inference')
  const response = await forecast
  assert.equal(response.status(),200)
  const result = await response.json()
  assert.ok(!result.missingFeatures.includes('bytes_lag_168h'))
  assert.equal(result.model, 'Fusion 50/50')
  await click('View prediction result')
  await page.getByText('Why this forecast?', { exact: true }).waitFor()
  await click('Reveal actual')
  await page.getByText(/Absolute error ·/).waitFor()
  assert.equal(assets.length, 0)
  await click('Upload CSV')
  await page.locator('input[type=file]').setInputFiles('docs/128_complete.csv')
  await click('Run Inference')
  await click('View prediction result')
  await page.getByRole('heading', { name: 'Prediction result' }).waitFor()
  assert.equal(assets.length, 1)
  await click('Bandwidth Simulation', 'link')
  await click('Interactive Simulation')
  for (const hours of [24, 48, 72]) {
    await click(hours / 24 + 'D')
    await click('Quick preview')
    const response = page.waitForResponse(r => r.url().endsWith('/bandwidth/simulate'))
    await click('Run preview')
    const replay = await (await response).json()
    assert.equal(replay.targets + replay.missingHours + replay.excludedHours, hours)
    const percent = (replay.congestion * 100).toFixed(3)
    await page.getByText('Selected hours: ' + percent + '%').waitFor()
    if (hours === 24) assert.equal(percent, '12.500')
  }
  assert.deepEqual(failures, [])
  console.log('Passed: schedule dialog, historical gap, XAI, CSV lazy loading, 1D/2D/3D previews')
} finally {
  await browser?.close()
  await server.close()
}
