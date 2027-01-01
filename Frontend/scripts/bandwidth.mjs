import assert from 'node:assert/strict'
import { readFileSync,writeFileSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

const server = await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
const report = JSON.parse(readFileSync('src/features/bandwidth/infrastructure/report.json','utf8'))
const widths = [1440,1280,768,390]
const frames = []
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({reducedMotion:'reduce'})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(5000)
  let unavailable = false
  let empty = false
  let conflict = false
  const session = {id:8,id_institution:241,source:'precomputed',status:'pending',start:'2024-07-10T12:00:00Z',policy:'fusion',
    limit:.05,hours:24,population:'shared',revision:1,elapsedHours:0,rows:[],skipped:[],
    metrics:{targets:0,congestion:null,reservedGB:0,wasteGB:0,shortfallGB:0,maeGB:null,rmseGB:null,wape:null,fallbackHours:0}}
  const decision = {hourStart:session.start,policy:'fusion',source:'fusion',fallback:false,baseBytes:1e9,marginBytes:2e9,reservedBytes:3e9,reservedMbps:6.66667}
  await page.route('**/*',async route=>{
    const url = new URL(route.request().url())
    const path = url.pathname.replace('/api/v1','')
    if(!url.pathname.startsWith('/api/')) return url.hostname==='127.0.0.1'?route.continue():route.abort()
    const ok = json=>route.fulfill({json})
    if(path==='/bandwidth/report') return ok(report)
    if(path==='/forecasts/institutions') return ok({institutions:[241],hours:['2024-06-01T00:00:00Z','2024-07-14T23:00:00Z']})
    if(path==='/bandwidth/allocate') return ok(decision)
    if(path==='/bandwidth/simulate') return ok({policy:'fusion',targets:1,missingHours:23,excludedHours:0,congestion:0,reservedGB:3,wasteGB:1,shortfallGB:0,
      rows:[{...decision,observedBytes:2e9,shortfallBytes:0,wasteBytes:1e9}]})
    if(path==='/simulations' && route.request().method()==='GET') return ok(empty?[]:[session])
    if(unavailable) return route.fulfill({status:503,json:{error:'Database unavailable'}})
    if(conflict) return route.fulfill({status:409,json:{error:'Conflict'}})
    if(path.endsWith('/control')) {
      assert.equal(route.request().postDataJSON().revision,session.revision)
      session.status='failed'
      session.elapsedHours=1
      session.skipped=[{hourStart:session.start,reason:'missing_target'}]
      session.revision++
    }
    return ok(session)
  })
  const click = name=>page.getByRole('button',{name,exact:true}).click()
  async function capture(name,title) {
    await page.getByText(title,{exact:true}).filter({visible:true}).first().waitFor()
    frames.push(name)
    for(const width of widths) {
      await page.setViewportSize({width,height:width===1440?1448:850})
      await page.mouse.move(0,0)
      await page.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name+' '+width)
      if(name==='Paused') {
        const ticks = await page.locator('[data-axis=hour]').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top))
        assert.equal(ticks.length,5)
        assert.equal(new Set(ticks).size,1,'Hour labels must align horizontally')
        assert.equal(await page.locator(width<768?'article:visible':'tbody tr:visible').count(),12)
      }
      await page.screenshot({path:'dist/bandwidth/'+name+'-'+width+'.png',fullPage:true})
    }
  }
  await page.goto(server.resolvedUrls.local[0]+'#bandwidth-simulation')
  for(const population of ['Shared Test','Operational Test']) {
    await click(population)
    for(const limit of ['5%','1%']) {
      await click(limit)
      await capture(population.split(' ')[0]+limit[0],'Fusion Policy Performance')
    }
  }
  await click('Matched Waste')
  await capture('Matched','Waste at matched congestion')
  await click('5%')
  await click('Shared Test')
  await click('Interactive Simulation')
  await capture('Configure','New allocation')
  await click('1h')
  await capture('OneHour','Calculate reservation')
  await click('Calculate reservation')
  await capture('Reservation','6.6667')
  await click('1D')
  await click('Quick preview')
  await capture('QuickPreview','Run preview')
  await click('Run preview')
  await capture('PreviewResult','Unused GB')
  await click('Recorded')
  await click('Create session')
  await capture('Ready','Press Play to start.')
  conflict=true
  await click('Step 1 hour')
  await capture('Conflict','Session conflict')
  conflict=false
  unavailable=true
  await click('Reload')
  await capture('Unavailable','Database unavailable')
  unavailable=false
  await click('Reload')
  await click('Step 1 hour')
  await capture('Failed','1 hour skipped')
  await click('Saved sessions')
  await capture('Sessions','#8 · Institution 241')
  empty=true
  await click('New allocation')
  await click('Saved sessions')
  await capture('Empty','No saved sessions in this database.')
  await click('Examples')
  await capture('Examples','First step')
  await click('Ready')
  await click('Step 1 hour')
  await capture('FirstStep','1 / 24 h')
  await click('Examples')
  await click('Paused')
  await capture('Paused','12 / 24 h')
  assert.deepEqual(await page.locator('main dl:first-of-type').first().locator('dd').allTextContents(),['1.029','0.530','0.568','0.069'])
  await click('Step 1 hour')
  await capture('Step','13 / 24 h')
  await click('Resume')
  await capture('Running','Pause')
  await click('Pause')
  await click('Cancel session')
  await capture('Cancel','Keep session')
  await click('Keep session')
  await click('Cancel session')
  await click('Confirm cancellation')
  await capture('Cancelled',/Session 241.*Cancelled/)
  await click('Examples')
  await click('Paused')
  await click('Finish all')
  await capture('Completed','24 / 24 h')
  assert.equal(await page.locator('tbody tr').count(),24)
  assert.deepEqual(errors,[])
  assert.equal(frames.length,24)
  const gallery = await browser.newPage({viewport:{width:1210,height:400}})
  for (const name of frames) {
    await gallery.setContent('<style>body{display:flex;gap:8px;margin:0;background:#ddd}img{width:100%}</style>'+
      widths.map(w=>'<div style="flex:none;width:'+w*.3+'px">'+w+' · '+name+'<img src="data:image/png;base64,'+
        readFileSync('dist/bandwidth/'+name+'-'+w+'.png').toString('base64')+'"></div>').join(''))
    await gallery.screenshot({path:'dist/bandwidth/'+name+'.png',fullPage:true})
  }
  writeFileSync('dist/bandwidth/index.html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Bandwidth Simulation</title><style>body{background:#100f10;color:white;font:16px system-ui;max-width:1210px;margin:auto;padding:20px}img{width:100%}a{color:#ffae87;line-height:3;margin-right:16px}</style><h1>Bandwidth Simulation · Chromium</h1>'+
    frames.map(name=>'<h2>'+name+'</h2>'+widths.map(w=>'<a href="'+name+'-'+w+'.png">'+w+' px</a>').join('')+'<img loading="lazy" alt="'+name+'" src="'+name+'.png">').join(''))
  console.log(frames.length*widths.length,'screens and local playback passed')
} finally {
  await browser?.close()
  await server.close()
}
