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
  await page.route('**/api/**',r=>{errors.push(r.request().url());return r.abort()})
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0]+'#prediction-playground')
  page.setDefaultTimeout(4500)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const modal=page.getByRole('dialog',{name:'Prediction modes'})
  const wait=t=>modal.getByText(t,{exact:true}).first().waitFor()
  const snap=async name=>{
    for(const width of [320,390,768,1280]){
      await page.setViewportSize({width,height:900})
      assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),name+' '+width)
      if(process.argv.includes('--snapshot') && (width===1280||width===390)) await page.screenshot({path:'dist/'+name+width+'.png'})
    }
  }
  await click('Prediction modes')
  await snap('modes')
  await modal.getByText('CSV examples').click()
  for(const [file,rows] of [['128_replay.csv',173],['128_complete.csv',168]]){
    const link=modal.locator('a[download="'+file+'"]')
    const csv=decodeURIComponent((await link.getAttribute('href')).split(',')[1])
    assert.equal(csv.trim().split('\n').length,rows+1)
  }
  await modal.getByText('CSV examples').click()
  await click('Upload 173 rows & replay')
  await snap('choose')
  await click('Try the 173-row demo')
  await wait('128_replay.csv')
  await snap('validation')
  await click('Replay now')
  await wait('1 / 6 targets'.replace(/^/,'Institution 128 · Auto · '))
  await click('Pause')
  await page.clock.fastForward(10000)
  assert.equal(await modal.locator('tbody tr').count(),1)
  await modal.locator('summary').filter({hasText:'Follow latest forecast'}).click()
  await wait('What if traffic changed?')
  const current=modal.getByText(/UTC .* Local tests/)
  const initial=await current.innerText()
  await click('Resume')
  for(let i=2;i<=6;i++){
    await page.clock.fastForward(5000)
    await wait('Institution 128 · Auto · '+i+' / 6 targets')
    assert.equal(await modal.locator('tbody tr').count(),i)
  }
  await wait('Waiting for data')
  assert.notEqual(await current.innerText(),initial)
  await modal.locator('summary').filter({hasText:'Follow latest forecast'}).click()
  await snap('waiting')
  await modal.locator('tbody tr').last().getByRole('button').click()
  await wait('What if traffic changed?')
  await click('Inspect all sensitivity tests')
  await wait('All 25 sensitivity tests')
  await click('Back to replay')
  const next=Date.parse('2024-07-10T18:00Z')
  const update=async id=>modal.locator('input[type=file]').setInputFiles({name:'update.csv',mimeType:'text/csv',buffer:Buffer.from(toCSV(historical(id,next)))})
  await update('241')
  await wait('Use the same institution ID as the original CSV.')
  await update('128')
  await wait('Institution 128 · Auto · 6 / 7 targets')
  await page.clock.fastForward(5000)
  await wait('Institution 128 · Auto · 7 / 7 targets')
  await click('Demo index')
  await click('Preview schedule')
  await wait('Schedule review')
  await click('Preview time away')
  await wait('Away')
  await click('Return to preview')
  await wait('Return')
  await click('Close prediction modes')
  await click('Prediction modes')
  await click('Use 168 rows')
  await click('Try the 168-row demo')
  await click('Run prediction')
  await wait('Prediction result')
  assert.deepEqual(errors,[])
  console.log('OK modes, local replay, pause, updated CSV, preview, single prediction')
} finally {await browser?.close();await server.close()}
