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
  // Exercise the final refresh without creating persistent schedules in the user's DB.
  const scheduled = {
    id: 911, sessionKey:'test-911', id_institution: 241, revision: 1, status: 'completed', hours: 1, elapsedHours: 1,
    start: '2024-07-10T12:00:00Z', interval_seconds: 5, limit: .05, policy: 'fusion',
    nextTarget: null, nextRunAt: null, error: null, predictions: 1,
  }
  const run = {
    runId: 11, model: 'Fusion 50/50', hourStart: scheduled.start, predictedBytes: 20000000,
    previousBytes: 10000000, reservedBytes: 60000000, reservedMbps: .133333, observedHours24: 24,
  }
  let reads = 0
  await page.route('**/automatic?limit=11', route => route.fulfill({json:[scheduled]}))
  await page.route('**/automatic/911', route => {
    const pending = ++reads === 1
    return route.fulfill({json:{
      ...scheduled, skipped:[], observationsReceived:pending?0:1,
      nextObservationAt:pending?new Date(Date.now()+1000).toISOString():null,
      comparison:{evaluatedHours:pending?0:1,maeBytes:pending?null:20000000,rmseBytes:pending?null:20000000,wape:null},
      rows:[pending?{...run,observationStatus:'pending'}:{...run,observationStatus:'available',observedBytes:0,errorBytes:20000000,absoluteErrorBytes:20000000}],
    }})
  })
  await click('Saved schedules')
  await page.getByText('#911 · Institution 241').click()
  await page.getByText(/Final observation pending/).waitFor()
  await click('Close')
  await click('Model Evaluation','link')
  await page.getByRole('heading',{name:'Model Evaluation',exact:true}).waitFor()
  await click('View server schedule')
  await page.getByRole('region',{name:'Schedule results'}).getByText('0.000000 GB').waitFor()
  assert.equal(reads,2)
  await click('Close')
  await click('Prediction vs Actual')
  const comparisons=page.getByRole('region',{name:'Hourly comparisons'})
  await comparisons.getByText('+20.000 MB',{exact:true}).waitFor()
  await comparisons.getByText('0.000 MB',{exact:true}).waitFor()
  await click('Close')
  assert.equal(reads,2)
  await page.reload()
  await page.getByText(/Institution 241 · 1\/1 h/).waitFor()
  assert.equal(reads,3)
  await click('Bandwidth Simulation','link')
  await page.getByRole('heading',{name:'Bandwidth Simulation',exact:true}).waitFor()
  await click('View server schedule')
  await page.getByRole('region',{name:'Schedule results'}).getByText('0.000000 GB').waitFor()
  assert.equal(reads,3)
  await click('Close')
  let unavailable=true
  await page.route('**/automatic/911', route => unavailable
    ? route.fulfill({status:503,json:{error:'Database unavailable'}}) : route.fallback())
  await page.reload()
  await page.getByRole('status').filter({hasText:'unavailable'}).waitFor()
  assert.deepEqual(failures.splice(0).map(url=>new URL(url).pathname),['/api/v1/automatic/911'])
  unavailable=false
  await click('View server schedule')
  await click('Retry')
  await page.getByRole('region',{name:'Schedule results'}).waitFor()
  await click('Close')
  await click('Stop following')
  await page.reload()
  await page.getByRole('heading',{name:'Bandwidth Simulation',exact:true}).waitFor()
  assert.equal(await page.getByText('View server schedule').count(),0)
  await click('Traffic Forecast','link')
  await page.route('**/automatic/911', route => route.fulfill({status:404,json:{error:'Unknown schedule'}}))
  await click('Automatic prediction')
  await click('Saved schedules')
  await page.getByText('#911 · Institution 241').click()
  await page.getByText('Schedule unavailable. Select another saved schedule.').waitFor()
  await click('Close')
  assert.deepEqual(failures.splice(0).map(url=>new URL(url).pathname),['/api/v1/automatic/911'])
  await page.reload()
  await page.getByRole('heading',{name:'Traffic Forecast',exact:true}).waitFor()
  assert.equal(await page.getByText('View server schedule').count(),0)
  await click('Open in Playground', 'link')
  await click('Edit selection')
  await page.getByRole('combobox', { name: 'Institution' }).selectOption('8')
  await page.getByLabel('Target date').fill('2024-06-04')
  await page.getByLabel('Hour · UTC').selectOption('22:00')
  await click('Apply selection')
  const gap = page.waitForResponse(r => r.url().endsWith('/inference/historical'))
  await click('Run Inference')
  const gapResult = await (await gap).json()
  assert.ok(gapResult.missingFeatures.includes('bytes_lag_168h'))
  assert.equal(gapResult.model,'Fusion 50/50')
  await page.getByRole('button',{name:'View prediction result'}).waitFor()
  await page.reload()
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
  await lifecycle(browser, server.resolvedUrls.local[0])
  console.log('Passed: shared schedule, reload, 503 recovery, 404 cleanup, historical gap, XAI, CSV lazy loading, 1D/2D/3D previews')
} finally {
  await browser?.close()
  await server.close()
}

async function lifecycle(browser, url) {
  // Two tabs share the origin, but keep separate sessionStorage and monitor instances.
  const context = await browser.newContext({viewport:{width:1440,height:960}})
  context.setDefaultTimeout(9000)
  const a = await context.newPage()
  const b = await context.newPage()
  const first = '2024-07-10T12:00:00Z'
  const job = {id:912,sessionKey:'test-912',id_institution:241,start:first,hours:24,
    interval_seconds:3600,limit:.05,policy:'fusion',status:'paused',revision:0,
    nextTarget:first,nextRunAt:null,elapsedHours:0,predictions:0,rows:[],skipped:[],error:null}
  const submissions = [], controls = []
  await context.route('**/api/v1/automatic**', async route => {
    const req = route.request()
    if(req.method()==='GET') return route.fulfill({json:req.url().includes('?')?[job]:job})
    const data = req.postDataJSON()
    if(req.url().endsWith('/automatic')) {
      submissions.push(data)
      if(submissions.length===1) return route.abort()
      return route.fulfill({status:201,json:job})
    }
    controls.push(data)
    job.revision++
    job.status = job.status==='paused'?'running':'paused'
    if(controls.length===2) return route.fulfill({status:409,json:{error:'Stale revision'}})
    return route.fulfill({json:job})
  })
  const button = (tab,name)=>tab.getByRole('button',{name,exact:true})
  for(const tab of [a,b]) {
    await tab.goto(url)
    await button(tab,'Automatic prediction').click()
  }
  await a.getByRole('switch').click()
  await button(a,'Save paused schedule').click()
  await button(a,'Retry').click()
  await button(a,'View schedule').click()
  assert.equal(submissions.length,2)
  assert.ok(submissions[0].request_id)
  assert.deepEqual(submissions[0],submissions[1])
  await button(b,'Saved schedules').click()
  await b.getByText('#912 · Institution 241').click()
  await button(b,'Resume').waitFor()
  await button(a,'Resume').click()
  await button(b,'Pause').waitFor()
  await button(b,'Pause').click()
  await button(b,'Resume').waitFor()
  assert.deepEqual(controls,[
    {action:'resume',revision:0,sessionKey:job.sessionKey},
    {action:'pause',revision:1,sessionKey:job.sessionKey},
  ])
  await context.close()
  console.log('Passed: create retry, two tabs, conflict recovery without duplicate actions')
}
