import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// Run after vite build. Keep every API request in the browser, including schedule reads.
const hours = Array.from({ length: 36 }, (_, i) => new Date(Date.UTC(2024, 6, 10, i)).toISOString())
const report = feature => JSON.parse(readFileSync('src/features/' + feature + '/infrastructure/report.json', 'utf8'))
const fixtures = {
  '/forecasts/institutions': { institutions: [241], hours },
  '/forecasts': hours.map((hourStart, i) => ({
    institutionId: '241', hourStart, fallback: false, previousBytes: 1e9 * i, observedBytes: 1e9 * (i + 1),
    predictedBytes: 2e9, fusionBytes: 2e9, xgbBytes: 3e9, lstmBytes: 1e9, gruBytes: 2e9,
  })),
  '/automatic': [],
  '/evaluations/models': report('evaluation'),
  '/bandwidth/report': report('bandwidth'),
}
const server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('https://**', route => route.abort())
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '')
    return path in fixtures ? route.fulfill({ json: fixtures[path] }) : route.fulfill({ status: 503 })
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const key = name => page.keyboard.press(name)
  const focused = async locator => assert.ok(await locator.evaluate(el => document.activeElement === el), String(locator))
  const widths = [320, 375, 390, 430, 667, 768, 820, 1024, 1184, 1280, 1366, 1440, 1920]
  async function checkLayout() {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 768 })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, page.url() + ' ' + width)
      assert.equal(await page.locator('nav:visible [aria-current=page]').count(), width >= 768 ? 1 : 0)
      if (width === 1440) assert.equal((await page.locator('aside').boundingBox()).width, 226)
      assert.deepEqual(await page.locator('.button-primary:visible, .button-secondary:visible, .nav-item:visible').evaluateAll(
        nodes => nodes.filter(el => el.offsetHeight < 44).map(el => el.textContent)), [])
    }
    console.log(page.url(), 'layout OK')
  }
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded', timeout: 20000 })
  await button('Automatic prediction').waitFor()
  await key('Tab')
  await focused(page.locator('.skip-link'))
  await key('Enter')
  await focused(page.locator('main'))
  await button('Automatic prediction').click()
  await button('Create schedule').waitFor()
  await focused(button('Close'))
  await key('Shift+Tab')
  await focused(button('Create schedule'))
  await key('Tab')
  await focused(button('Close'))
  await key('Escape')
  await focused(button('Automatic prediction'))
  const target = page.getByRole('button', { name: /forecast details$/ })
  await target.focus()
  await key('ArrowLeft')
  await page.getByRole('tooltip').waitFor()
  await key('Escape')
  assert.equal(await page.getByRole('tooltip').count(), 0)
  await key('End')
  await focused(target)
  await key('Enter')
  await page.getByRole('dialog').waitFor()
  await key('Escape')
  await focused(target)
  await checkLayout()
  await page.setViewportSize({ width: 320, height: 640 })
  await button('Menu').click()
  await focused(button('Close'))
  await key('Shift+Tab')
  await focused(page.getByRole('link', { name: 'Prediction Playground' }))
  await page.getByRole('link', { name: 'Model Evaluation' }).click()
  await button('Metric definitions').waitFor()
  await focused(page.locator('h1'))
  await button('Metric definitions').click()
  await key('Escape')
  await focused(button('Metric definitions'))
  await checkLayout()
  await page.getByRole('link', { name: 'Bandwidth Simulation' }).click()
  await page.getByRole('button', { name: /^View .* policy$/ }).first().focus()
  await page.getByRole('tooltip').waitFor()
  await key('Escape')
  assert.equal(await page.getByRole('tooltip').count(), 0)
  await checkLayout()
  await page.getByRole('link', { name: 'Prediction Playground' }).click()
  const view = () => button('View prediction result').click()
  const run = () => button('Run Inference').click()
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('241')
  await checkLayout()
  let attempts = 0
  const previousBytes = 12611235
  const predictedBytes = 22119000
  await page.route('**/inference/historical', route => {
    const { target, model, id_institution } = route.request().postDataJSON()
    attempts++
    if (attempts === 1) return route.fulfill({ status: 503 })
    const weight = model === 'Auto' ? .5 : model === 'XGBoost' ? 1 : 0
    const factors = Array.from({ length: weight === .5 ? 49 : weight ? 25 : 24 }, (_, i) => ({
      key: 'bytes_lag_' + (i + 1) + 'h', value: previousBytes,
      source: weight && i < 25 ? 'XGBoost' : 'LSTM', contributionBytes: [16000000, -12000000, 9000000, -5000000, 2000000][i] ?? 0,
    }))
    const bytes = weight * 31643000 + (1 - weight) * 12595000
    return route.fulfill({ json: {
      institutionId: String(id_institution), hourStart: target, previousBytes,
      predictedBytes: bytes, xgbBytes: 31643000, lstmBytes: 12595000,
      model: model === 'Auto' ? 'Fusion 50/50' : model,
      explanation: {
        factors, xgbWeight: weight, lstmWeight: 1 - weight, lstmReferenceBytes: weight === 1 ? null : 41059000,
        referenceCorrectionBytes: bytes - previousBytes - 10000000, floorAdjustmentBytes: 0,
        numericalErrorBytes: 0, changeBytes: attempts === 2 ? 0 : bytes - previousBytes,
      },
    } })
  })
  await run()
  await page.getByText(/Inference service unavailable/).waitFor()
  await button('Retry Inference').click()
  await page.getByText('Explanation unavailable').waitFor()
  await button('Retry Inference').click()
  await view()
  await page.getByText('Hidden', { exact: true }).waitFor()
  if (process.argv.includes('--snapshot')) {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.screenshot({ path: 'dist/playground-' + width + '.png', fullPage: true })
    }
  }
  await page.getByText((predictedBytes / 1e6).toFixed(3), { exact: true }).waitFor()
  await page.getByText('12.611', { exact: true }).waitFor()
  await checkLayout()
  await button('Reveal actual').click()
  assert.equal(await page.getByText('Hidden', { exact: true }).count(), 0)
  await page.getByLabel('Result unit').selectOption('GB')
  await page.getByText('0.022119', { exact: true }).waitFor()
  await page.getByText('How the numbers add up').click()
  await page.getByText(/All effects ·/).click()
  assert.equal(await page.locator('main li').count(), 49)
  await checkLayout()
  for (const model of ['XGBoost', 'LSTM ensemble']) {
    await button('New prediction').click()
    assert.equal(await page.getByRole('combobox', { name: 'Institution' }).inputValue(), '241')
    await page.getByLabel('Model', { exact: true }).selectOption(model)
    await run()
    await view()
    await page.getByText('Hidden', { exact: true }).waitFor()
    await page.getByLabel('Result unit').selectOption('MB')
    await page.getByText(model === 'XGBoost' ? '31.643' : '12.595', { exact: true }).waitFor()
  }
  await button('Upload CSV').click()
  await checkLayout()
  await button('Missing last value').click()
  await page.getByText('CSV validation error').waitFor()
  await button('Missing weekly lag').click()
  await page.getByText(/Missing weekly lag. Include/).waitFor()
  assert.equal(await button('Run Inference').count(), 0)
  await button('Remove file').click()
  await button('Gap in history').click()
  await page.getByText('XGBoost Fallback', { exact: true }).waitFor()
  await run()
  await view()
  await page.getByText(/What if traffic/).waitFor()
  assert.equal(await button('Reveal actual').count(), 0)
  await button('New prediction').click()
  await page.locator('input[type=file]').setInputFiles('docs/128_complete.csv')
  await button('Run Inference').click()
  await button('View prediction result').waitFor()
  await focused(button('Run Again'))
  await button('View prediction result').click()
  await focused(page.locator('#prediction-result'))
  assert.equal(attempts, 5)
  await checkLayout()
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
