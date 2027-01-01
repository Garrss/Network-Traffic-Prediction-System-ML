import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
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
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, hasTouch: process.argv.includes("--touch"), reducedMotion: 'reduce' })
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
  const viewports = [
    [320,568], [360,740], [375,667], [390,844], [430,932], [640,360], [667,375],
    [767,900], [768,1024], [820,1180], [844,390], [1024,768], [1183,670], [1184,670],
    [1280,720], [1366,768], [1440,1056], [1920,1080],
  ]
  async function checkLayout() {
    for (const [width,height] of viewports) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, page.url() + ' ' + width)
      assert.equal(await page.locator('nav:visible [aria-current=page]').count(), width >= 768 ? 1 : 0)
      const clipped = await page.evaluate(() => {
        const nodes = document.querySelectorAll('section,nav,fieldset,article,button.form-control,.button-primary,.button-secondary,.nav-item,main header')
        return [...nodes].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth+2 && !el.closest('dialog:not([open])'))
          .map(el=>[el.tagName,el.innerText.slice(0,36),el.scrollWidth-el.clientWidth])
      })
      assert.deepEqual(clipped,[],page.url()+' '+width+' '+JSON.stringify(clipped))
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
  await page.getByRole('heading', {name:'Forecast details'}).waitFor()
  await key('Escape')
  await page.waitForFunction(() => document.activeElement?.hasAttribute('data-forecast-target'))
  await focused(target)
  await checkLayout()
  await page.setViewportSize({ width: 320, height: 640 })
  if (process.argv.includes('--touch')) await button('Menu').tap()
  else await button('Menu').click()
  await focused(button('Close'))
  await key('Shift+Tab')
  await focused(page.getByRole('link', { name: 'Prediction Playground' }))
  await page.getByRole('link', { name: 'Model Evaluation' }).click()
  await button('Guide').waitFor()
  await focused(page.locator('h1'))
  await button('Guide').click()
  await key('Escape')
  await page.waitForFunction(() => document.activeElement?.matches('button') && document.activeElement.textContent.includes('Guide'))
  await focused(button('Guide'))
  await checkLayout()
  await page.getByRole('link', { name: 'Bandwidth Simulation' }).click()
  await page.getByRole('button', { name: /^View .* policy$/ }).first().focus()
  await page.getByRole('tooltip').waitFor()
  await key('Escape')
  assert.equal(await page.getByRole('tooltip').count(), 0)
  await checkLayout()
  await button('Interactive Simulation').click()
  await button('Create session').waitFor()
  await checkLayout()
  await button('Examples').click()
  await button('Paused').click()
  await button('Resume').waitFor()
  if (process.argv.includes('--touch')) {
    await page.setViewportSize({width:320,height:568})
    await button('Step 1 hour').tap()
    await page.getByText('13 / 24 h').waitFor()
    await button('Cancel session').tap()
    await button('Keep session').tap()
    await button('Resume').waitFor()
  }
  await checkLayout()
  await page.getByRole('link', { name: 'Prediction Playground' }).click()
  const view = () => button('View prediction result').click()
  const run = () => button('Run Inference').click()
  const frames = []
  const snapshot = async name => {
    if (!process.argv.includes('--snapshot')) return
    frames.push(name)
    for (const width of [1440, 1280, 768, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.mouse.move(2, 2)
      await page.evaluate(() => window.scrollTo(0,0))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, name + ' ' + width)
      await page.screenshot({ path: 'dist/audit/' + name + '-' + width + '.png', fullPage: true, animations: 'disabled' })
    }
    console.log(name)
  }
  await button('Edit selection').click()
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('8')
  await page.getByLabel('Target date').fill('2024-06-04')
  await page.getByLabel('Hour · UTC').selectOption('22:00')
  await button('Apply selection').click()
  const validation = page.locator('summary').filter({ hasText: 'Feature validation' })
  await page.getByText(/Missing weekly lag. Include/).waitFor()
  assert.equal(await button('Run Inference').count(),0)
  await snapshot('Validation')
  await page.setViewportSize({width:1440, height:1000})
  await button('Edit selection').click()
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('241')
  await page.getByLabel('Target date').fill('2024-07-10')
  await page.getByLabel('Hour · UTC').selectOption('12:00')
  await button('Apply selection').click()
  await page.getByText('Observed traffic', {exact:true}).waitFor()
  await page.mouse.move(2, 2)
  await snapshot('Setup')
  await validation.click()
  await page.getByLabel('Model', {exact:true}).selectOption('XGBoost')
  await page.getByText('XGBoost', {exact:true}).filter({visible:true}).first().waitFor()
  await page.getByLabel('Model', {exact:true}).selectOption('Auto')
  await validation.click()
  await checkLayout()
  let attempts = 0
  let resume
  const pending = new Promise(resolve => { resume = resolve })
  const previousBytes = 12611235
  const predictedBytes = 22119000
  await page.route('**/inference/historical', async route => {
    const { target, model, id_institution } = route.request().postDataJSON()
    attempts++
    if (attempts === 1) {
      await pending
      return route.fulfill({ status: 503 })
    }
    const fallback = id_institution === 8
    const prior = fallback ? 4342000 : previousBytes
    const weight = fallback ? 1 : model === 'Auto' ? .5 : model === 'XGBoost' ? 1 : 0
    const factors = Array.from({ length: weight === .5 ? 49 : weight ? 25 : 24 }, (_, i) => ({
      key: 'bytes_lag_' + (i + 1) + 'h', value: previousBytes,
      source: weight && i < 25 ? 'XGBoost' : 'LSTM', contributionBytes: [16000000, -12000000, 9000000, -5000000, 2000000][i] ?? 0,
    }))
    const bytes = weight * 31643000 + (1 - weight) * 12595000
    return route.fulfill({ json: {
      institutionId: String(id_institution), hourStart: target, previousBytes: prior,
      predictedBytes: bytes, xgbBytes: 31643000, lstmBytes: fallback ? null : 12595000,
      model: fallback ? 'XGBoost Fallback' : model === 'Auto' ? 'Fusion 50/50' : model,
      explanation: {
        factors, xgbWeight: weight, lstmWeight: 1 - weight, lstmReferenceBytes: weight === 1 ? null : 41059000,
        referenceCorrectionBytes: bytes - prior - 10000000, floorAdjustmentBytes: 0,
        numericalErrorBytes: 0, changeBytes: attempts === 2 ? 0 : bytes - prior,
      },
    } })
  })
  await run()
  await page.getByText('Running inference…').waitFor()
  await snapshot('Running')
  resume()
  await page.getByText(/Inference service unavailable/).waitFor()
  await button('Retry Inference').click()
  await page.getByText('Invalid forecast explanation').waitFor()
  await snapshot('Invalid')
  await button('Retry Inference').click()
  await view()
  await page.getByText('Hidden', { exact: true }).waitFor()
  await snapshot('Forecast')
  await page.getByText((predictedBytes / 1e6).toFixed(3), { exact: true }).waitFor()
  await page.getByText('12.611', { exact: true }).waitFor()
  await checkLayout()
  await button('Reveal actual').click()
  assert.equal(await page.getByText('Hidden', { exact: true }).count(), 0)
  await snapshot('Observed')
  await button('Back to forecast').click()
  await page.getByLabel('Result unit').selectOption('GB')
  await page.getByText('0.022119', { exact: true }).waitFor()
  await page.getByText('How the numbers add up').click()
  await page.getByLabel('Result unit').selectOption('MB')
  await snapshot('Calculation')
  await button('Inspect all 49 effects').click()
  await snapshot('All')
  assert.equal(await page.locator('main li').count(), 49)
  await checkLayout()
  for (const model of ['XGBoost', 'LSTM ensemble']) {
    await button('New prediction').click()
    await page.getByText(/Institution 241/).first().waitFor()
    await button(model).click()
    await run()
    await view()
    await page.getByText('Hidden', { exact: true }).waitFor()
    await page.getByLabel('Result unit').selectOption('MB')
    await snapshot(model.split(' ')[0])
    await page.getByText(model === 'XGBoost' ? '31.643' : '12.595', { exact: true }).waitFor()
  }
  await button('New prediction').click()
  await button('Gap example').click()
  await run()
  await view()
  await snapshot('Fallback')
  await button('Upload CSV').click()
  await snapshot('Empty')
  await button('Preview Template').click()
  await page.getByRole('link', { name: 'Download Template' }).waitFor()
  await key('Escape')
  await checkLayout()
  await button('Missing last value').click()
  await page.getByText('CSV validation error').waitFor()
  await snapshot('CsvError')
  await button('All scenarios').click()
  await page.getByRole('button', { name: /CSV · Missing weekly lag/ }).click()
  await page.getByText(/Missing weekly lag. Include/).waitFor()
  await snapshot('Missing')
  assert.equal(await button('Run Inference').count(), 0)
  await button('Remove file').click()
  await button('Gap in history').click()
  await page.getByText('XGBoost Fallback', { exact: true }).waitFor()
  await snapshot('Upload')
  await run()
  await view()
  await snapshot('Sensitivity')
  await page.getByText(/What if traffic/).waitFor()
  assert.equal(await button('Reveal actual').count(), 0)
  await button('New prediction').click()
  await page.locator('input[type=file]').setInputFiles('docs/128_complete.csv')
  await button('Run Inference').click()
  await button('View prediction result').waitFor()
  await focused(button('Run Again'))
  await button('View prediction result').click()
  await focused(page.locator('#prediction-result'))
  assert.equal(attempts, 6)
  await button('Historical Data').click()
  await button('Error example').click()
  await page.getByText(/Simulated failure/).waitFor()
  await button('New prediction').click()
  await page.route('**/inference/historical', route => route.abort())
  await run()
  await page.getByText(/Could not reach/).waitFor()
  await snapshot('Offline')
  await button('New prediction').click()
  await page.route('**/inference/historical', async route => {
    await new Promise(resolve => setTimeout(resolve, 400))
    await route.fulfill({status:503})
  })
  await run()
  await button('Cancel').click()
  await page.getByText(/Inference cancelled/).waitFor()
  if (frames.length) {
    const order = ['Setup', 'Forecast', 'Observed', 'Calculation', 'All', 'XGBoost', 'LSTM', 'Upload', 'Sensitivity', 'Invalid', 'Fallback', 'Running', 'Empty', 'Validation', 'CsvError', 'Missing', 'Offline']
    assert.deepEqual([...frames].sort(), [...order].sort())
    writeFileSync('dist/audit/index.html', `<!doctype html><html lang="id"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>CESNET · Audit Playground</title>
      <style>body{font:16px/1.5 system-ui;color:#f8f6f5;background:#100f10;margin:3vw auto;padding:0 4vw;max-width:1210px}
      a{color:#ffae87;margin-right:1rem;display:inline-block;padding:8px 0}img{width:100%;display:block;border-radius:10px}
      section{margin:3rem 0}h2{margin:0}p{color:#beb7b4}</style>
      <h1>Prediction Playground · Tahap 3.1</h1>
      <p>Tangkapan Chromium. Historical memakai respons uji, CSV memakai model lokal. Pilih ukuran untuk melihat tampilan penuh.</p>
      <nav>${order.map(name => '<a href="#'+name+'">'+name+'</a>').join('')}</nav>
      ${order.map(name => '<section id="'+name+'"><h2>'+name+'</h2>'+[1440,1280,768,390].map(width =>
        '<a href="'+name+'-'+width+'.png">'+width+' px</a>').join('')+'<img loading="lazy" alt="'+name+'" src="'+name+'.png"></section>').join('')}</html>`)

    const gallery = await browser.newPage({viewport:{width:1210,height:400}})
    for (const name of frames) {
      await gallery.setContent('<style>body{display:flex;align-items:start;gap:8px;margin:0;background:#ddd}img{width:100%}</style>' +
        [1440,1280,768,390].map(width => '<div style="flex:none;width:' + width * .3 + 'px">' + width + ' · ' + name + '<br><img src="data:image/png;base64,' + readFileSync('dist/audit/' + name + '-' + width + '.png').toString('base64') + '"></div>').join(''))
      await gallery.screenshot({ path: 'dist/audit/' + name + '.png', fullPage:true })
    }
  }
  await checkLayout()
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
