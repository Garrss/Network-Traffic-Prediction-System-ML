// Build first. All API responses are local fixtures, including cancellation.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const start = '2024-07-10T12:00:00Z'
const job = {
  id: 17, id_institution: 241, revision: 1, status: 'running', start, interval_seconds: 60,
  hours: 24, elapsedHours: 13, policy: 'Fusion', limit: .05, error: null,
  nextTarget: start, nextRunAt: new Date(Date.now() + 60000).toISOString(), rows: [], skipped: [],
}
const forecast = { institutionId: '241', hourStart: start, fallback: false, previousBytes: 12e6,
  observedBytes: 15e6, predictedBytes: 16e6, fusionBytes: 16e6, xgbBytes: 15e6, lstmBytes: 17e6, gruBytes: 14e6 }
const fixtures = {
  '/forecasts/institutions': { institutions: [241], hours: [start] },
  '/forecasts': [forecast], '/automatic': [job], '/automatic/17': job,
}
const server = await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ reducedMotion:'reduce' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  let fail = false
  let conflict = false
  let reads = 0
  const actions = []
  await page.route('https://**', route => route.abort())
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1','')
    if(path==='/automatic/17') reads++
    if (path === '/automatic/17/control') {
      const {action,revision}=route.request().postDataJSON()
      assert.equal(revision,job.revision)
      if(conflict) return route.fulfill({status:409,json:{error:'Out of date'}})
      if(action==='run_now' || action==='resume'){
        actions.push(action)
        job.status=action==='run_now'?'paused':'running'
        job.revision++
        return route.fulfill({json:job})
      }
      actions.push(route.request().postDataJSON().action)
      job.status = 'cancelled'
      return route.fulfill({json:job})
    }
    if (fail || !(path in fixtures)) return route.fulfill({status:503,json:{error:'Connection interrupted'}})
    return route.fulfill({json:fixtures[path]})
  })
  const button = name => page.getByRole('button',{name,exact:true})
  const focus = async name => assert.ok(await button(name).evaluate(el => document.activeElement === el), name)
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0])
  await button('Automatic prediction').click()
  await button('Saved schedules').click()
  await page.getByRole('button',{name:/#17/}).click()
  const timer = page.getByRole('timer')
  assert.equal(await timer.getAttribute('aria-live'),'off')
  assert.match(await timer.innerText(),/Next run in/)
  assert.equal(await page.getByRole('progressbar').getAttribute('value'),'13')
  await page.getByText('Running',{exact:true}).waitFor()
  const fit = async () => {
    for (const width of [320,390,768,1280,1440]) {
      await page.setViewportSize({width,height:740})
      const overflow = await page.locator('dialog[open]').evaluateAll(ds => ds.map(d=>d.scrollWidth-d.clientWidth))
      assert.ok(overflow.every(n=>n<=1),width+'px '+overflow)
      const results = page.getByRole('region',{name:'Schedule results'})
      if (await results.count()) assert.ok(await results.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      if (process.argv.includes('--snapshot') && [320,1280].includes(width)) {
        await page.screenshot({path:'dist/feedback-'+width+'-'+overflow.length+'.png'})
      }
    }
  }
  await fit()
  await button('Cancel schedule').click()
  await focus('Keep schedule')
  await page.keyboard.press('Shift+Tab')
  await focus('Confirm cancellation')
  await fit()
  await page.keyboard.press('Escape')
  await button('Keep schedule').waitFor({state:'hidden'})
  await page.waitForFunction(() => document.activeElement?.textContent === 'Cancel schedule')
  await focus('Cancel schedule')
  assert.deepEqual(actions,[])
  await page.setViewportSize({width:1280,height:800})
  await button('Leave schedule').click()
  await page.getByText('Schedule view closed').waitFor()
  const priorReads=reads
  await page.clock.fastForward(61000)
  assert.equal(reads,priorReads)
  if(process.argv.includes('--snapshot')) await page.screenshot({path:'dist/away.png'})
  job.status='failed'
  job.revision++
  let release
  const gate=new Promise(resolve=>{release=resolve})
  await page.route('**/automatic/17',async route=>{await gate;await route.fallback()},{times:1})
  await button('Return to schedule').click()
  await page.getByText('Synchronizing schedule').waitFor()
  assert.equal(await button('Pause').count(),0)
  release()
  await button('Retry once').waitFor()
  assert.equal(reads,priorReads+1)
  await page.setViewportSize({width:390,height:948})
  if(process.argv.includes('--snapshot')) await page.screenshot({path:'dist/failed.png'})
  await button('Retry once').click()
  await page.getByText('Paused',{exact:true}).waitFor()
  conflict=true
  await button('Resume').click()
  await page.getByText('Out of date',{exact:true}).waitFor()
  assert.equal(await button('Resume').count(),0)
  conflict=false
  job.revision++
  await button('Refresh').click()
  await button('Resume').click()
  await page.getByText('Running',{exact:true}).waitFor()
  await page.context().setOffline(true)
  await page.getByText('Connection lost').waitFor()
  assert.equal(await button('Pause').count(),0)
  await page.context().setOffline(false)
  await button('Pause').waitFor()
  job.status='waiting_for_data'
  await button('Refresh').click()
  await page.getByText('Waiting for data',{exact:true}).first().waitFor()
  job.status='running'
  await page.clock.fastForward(30000)
  await button('Pause').waitFor()
  fail = true
  await button('Refresh').click()
  await page.getByText('Schedule unavailable').waitFor()
  fail = false
  await button('Retry').click()
  await page.getByText('Schedule updated').waitFor()
  await button('Dismiss notification').click()
  job.nextTarget = '2024-07-10T13:00:00Z'
  job.elapsedHours++
  job.rows.push({...forecast, model:'Fusion 50/50',runId:14,observedHours24:24,reservedMbps:.06})
  job.nextRunAt = new Date(Date.now()-1000).toISOString()
  await page.clock.fastForward(30000)
  await page.locator('dialog[open] [data-hour="1"]').waitFor()
  await page.getByText(/Forecast ready/).waitFor()
  await page.getByText('Awaiting update').waitFor()
  await fit()
  await button('Cancel schedule').click()
  await button('Confirm cancellation').click()
  await page.getByText('Cancelled',{exact:true}).waitFor()
  assert.deepEqual(actions,['run_now','resume','cancel'])
  assert.equal(await timer.count(),0)
  assert.deepEqual(errors,[])
  console.log('Feedback OK: countdown, progress, keyboard, recovery, toast, cancellation and layout')
} finally {
  await browser?.close()
  await server.close()
}
