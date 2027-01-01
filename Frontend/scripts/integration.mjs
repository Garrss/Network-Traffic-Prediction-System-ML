import { viewports } from './viewports.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {historical} from '../src/features/playground/infrastructure/historical.ts'
import {toCSV} from '../src/features/playground/application/input.ts'

const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
let browser
try {
  browser=await chromium.launch()
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://**',r=>r.abort())
  await page.route('**/api/**',r=>{errors.push(r.request().url());return r.fulfill({status:503})})
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0]+'#prediction-playground')
  page.setDefaultTimeout(4500)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const modal=page.getByRole('dialog',{name:'Prediction modes'})
  const wait=t=>modal.getByText(t,{exact:true}).first().waitFor()
  const issues=new Set()
  const snap=async name=>{
    for(const [width,height] of viewports){
      await page.setViewportSize({width,height})
      const failures=await page.evaluate(()=>{
        const root=document.querySelector('dialog[open]')??document.body
        const problems=[]
        if(document.documentElement.scrollWidth>innerWidth) problems.push('page')
        if(root.scrollWidth>root.clientWidth+1) problems.push('surface')
        for(const el of root.querySelectorAll('div,article,section,header,nav,button,a,p,h1,h2,h3,span,li,td,th,label')){
          if(el.classList.contains("sr-only")||!el.clientWidth||el.scrollWidth<=el.clientWidth+2) continue
          if(['auto','scroll'].includes(getComputedStyle(el).overflowX)) continue
          problems.push(el.tagName+'.'+el.classList[0]+' '+(el.scrollWidth-el.clientWidth)+' '+el.textContent.slice(0,24))
        }
        return problems
      })
      if(failures.length) issues.add(name+' '+width+' '+failures.join(' | '))
      if(process.argv.includes('--snapshot')) await page.screenshot({path:'dist/'+name+'-'+width+'.png'})
    }
  }
  await snap('playground')
  for(const width of [320,360,390]){
    await page.setViewportSize({width,height:640})
    await click('Menu')
    const menu=page.getByRole('dialog',{name:'Dashboard menu'})
    assert.ok(await menu.evaluate(el=>el.scrollWidth<=el.clientWidth && el.offsetHeight<=innerHeight))
    await page.keyboard.press('Escape')
    await menu.waitFor({state:'hidden'})
  }
  await click('Prediction modes')
  await snap('modes')
  await page.setViewportSize({width:320,height:568})
  const examples=modal.getByText('CSV examples')
  await examples.click()
  const close=modal.getByRole('button',{name:'Close prediction modes'})
  assert.ok(Math.abs((await examples.boundingBox()).y-(await close.boundingBox()).y)<5)
  for(const link of await modal.locator('a[download]').all()){
    const box=await link.boundingBox()
    assert.ok(box && box.x>=0 && box.x+box.width<=320)
  }
  await examples.click()
  await click('Upload 173 rows & replay')
  await snap('choose')
  await click('Try the 173-row demo')
  await wait('128_replay.csv')
  await snap('validation')
  await click('Replay now')
  await wait('1 / 6 targets'.replace(/^/,'Institution 128 · Auto · '))
  const link=name=>page.getByRole('link',{name,exact:true}).first().click()
  const text=name=>page.getByText(name,{exact:true}).first().waitFor()
  const progress=async n=>page.locator('progress[aria-label="Forecasts generated"][value="'+n+'"]').waitFor()
  await snap('player')
  const before=await modal.locator('tbody tr td').nth(1).innerText()
  await modal.getByRole('link',{name:'Traffic Forecast'}).click()
  await progress(1)
  await page.locator('[data-hour="1"]').waitFor()
  assert.ok((await page.locator('[data-hour="1"]').getAttribute('aria-label')).includes(before+' MB'))
  await snap('forecast')
  await click('Explain forecast')
  await text('What if traffic changed?')
  await page.clock.fastForward(5000)
  await text('Previous hour')
  await snap('xai')
  await click('Pause')
  await click('Dashboard')
  await progress(2)
  await click('Compare')
  assert.equal(await page.locator('[data-observation]').count(),1)
  await snap('compare')
  await link('Model Evaluation')
  const metrics=page.getByRole('region',{name:'Replay evaluation'})
  await metrics.getByText('1 / 2',{exact:true}).waitFor()
  await metrics.getByText(/Local CSV Replay .*128/).waitFor()
  await snap('evaluation')
  await link('Prediction vs Actual')
  await click('Reservation')
  await text('Bandwidth reservation')
  await snap('reservation')
  await click('Resume')
  await page.clock.fastForward(5000)
  await progress(3)
  await click('Dashboard')
  await link('CSV replay')
  await wait('Institution 128 · Auto · 3 / 6 targets')
  for(let i=4;i<=6;i++){
    await page.clock.fastForward(5000)
    await wait('Institution 128 · Auto · '+i+' / 6 targets')
  }
  await wait('Waiting for data')
  await modal.getByRole('link',{name:'Traffic Forecast'}).click()
  await progress(6)
  await click('Compare')
  assert.equal(await page.locator('[data-observation]').count(),5)
  await click('Dashboard')
  await page.locator('[data-hour="1"]').click()
  await page.getByRole('link',{name:'Open in Playground'}).click()
  await wait('Prediction result')
  await click('Reveal actual')
  await wait('Back to forecast')
  await click('Back to replay')
  await modal.getByRole('link',{name:'Traffic Forecast'}).click()
  await click('Cancel demo')
  await snap('cancel')
  await click('Confirm cancellation')
  await click('Exit demo')
  await page.getByRole('button',{name:'Prediction modes'}).waitFor()
  assert.deepEqual(errors,[])
  assert.deepEqual([...issues],[])
  console.log('OK: one local CSV session across Playground, forecast, XAI, actuals, evaluation, reservation and return')
} finally {await browser?.close();await server.close()}
