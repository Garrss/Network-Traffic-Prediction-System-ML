import { viewports } from './viewports.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const server = await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
let browser
try {
  browser=await chromium.launch()
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror', e=>errors.push(e.message))
  let online=false
  const posts=[]
  const hours=Array.from({length:72},(_,i)=>new Date(Date.UTC(2024,6,10,12+i)).toISOString())
  await page.route('https://**',route=>route.abort())
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname
    if(online && path.endsWith('/forecasts/institutions')) return route.fulfill({json:{institutions:[241,128],hours}})
    if(online && path.endsWith('/forecasts')) return route.fulfill({json:[{institutionId:'241',hourStart:hours[0],predictedBytes:1,previousBytes:1,observedBytes:2,fusionBytes:1,xgbBytes:3,lstmBytes:2,gruBytes:1}]})
    if(online && path.endsWith('/automatic') && route.request().method()==='POST'){
      posts.push(route.request().postDataJSON())
      await new Promise(r=>setTimeout(r,400))
      return posts.length===1 ? route.fulfill({status:503,json:{error:'Service unavailable. Settings retained.'}}) : route.fulfill({json:{id:17}})
    }
    return route.fulfill({status:503})
  })
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const wait=name=>page.getByText(name,{exact:true}).first().waitFor()
  const shot=async name=>page.screenshot({path:'dist/setup-'+name+'.png'})
  await page.goto(server.resolvedUrls.local[0])
  await click('Open saved replay')
  await click('Automatic prediction')
  await wait('23 hr')
  for(const [width,height] of viewports.toReversed()){
    await page.setViewportSize({width,height})
    await shot(width)
    assert.ok(await page.locator('dialog[open]').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
  }
  await click('5s demo')
  await wait('1m 55s')
  await click('3 days')
  await wait('5m 55s')
  await page.getByLabel('Institution',{exact:true}).selectOption('128')
  await click('1% · XGBoost')
  await page.getByRole('switch').click()
  await click('Save paused schedule')
  await wait('Schedule saved · Resume to start')
  assert.equal(await page.getByRole('progressbar',{name:'Forecasts generated'}).getAttribute('value'),'0')
  await click('Resume')
  await wait('XGBoost')
  await wait('Running')
  await click('Cancel demo')
  await click('Confirm cancellation')
  await click('Exit demo')
  await page.setViewportSize({width:1280,height:810})
  online=true
  await click('Reconnect to service')
  await click('Automatic prediction')
  await page.getByRole('button',{name:'Saved schedules'}).waitFor()
  await page.getByLabel('Institution',{exact:true}).selectOption('128')
  await click('2 days')
  await click('1 minute')
  await click('1% · XGBoost')
  await click('Create schedule')
  await wait('Creating schedule…')
  await wait('Could not save')
  await shot('error')
  await click('Retry')
  await wait('Schedule started')
  await shot('done')
  assert.equal(posts.length,2)
  assert.deepEqual(posts[0],posts[1])
  assert.deepEqual(posts[0],{id_institution:128,start:hours[0],hours:48,interval_seconds:60,limit:.01,auto_start:true})
  assert.deepEqual(errors,[])
  console.log('Setup OK: ' + viewports.length + ' viewports, 24/48/72h, demo timing, pause, XGBoost, API, retry')
} finally {
  await browser?.close()
  await server.close()
}
