import assert from 'node:assert/strict'
import { readFileSync,writeFileSync } from 'node:fs'
import { preview } from 'vite'
import { chromium } from 'playwright-core'

const server = await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
const report = JSON.parse(readFileSync('src/features/evaluation/infrastructure/report.json','utf8'))
const widths = [1440,1280,768,390]
const frames = []
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({reducedMotion:'reduce'})
  const errors = []
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(5000)
  let release
  const pending = new Promise(resolve=>{release=resolve})
  let response = {status:503}
  await page.route('**/*', async route=>{
    const url = new URL(route.request().url())
    if(url.pathname.endsWith('/evaluations/models')) {
      await pending
      return route.fulfill(response)
    }
    return url.hostname==='127.0.0.1'?route.continue():route.abort()
  })
  const button = name=>page.getByRole('button',{name,exact:true})
  const click = name=>button(name).click()
  async function capture(name,title) {
    await page.getByText(title,{exact:true}).first().waitFor()
    frames.push(name)
    for(const width of widths) {
      await page.setViewportSize({width,height:width===1440?1263:850})
      await page.mouse.move(0,0)
      await page.evaluate(()=>{window.scrollTo(0,0);return document.fonts.ready})
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name)
      if(['Shared','Operational','Busy','OperationalBusy'].includes(name)) {
        const full = !name.startsWith('Operational')
        const busy = name.endsWith('Busy')
        const rows = page.locator(width<768?'article h3':'tbody th')
        assert.equal(await rows.count(),full?6:3)
        assert.equal(await rows.first().innerText(),busy?'Previous hour':full?'Fusion 50/50':'Fusion + fallback')
        assert.equal(await page.locator('ol').first().locator('li').count(),full?6:3)
        assert.equal(await page.locator('ol').first().locator('li').first().locator('span').last().innerText(),
          busy?(full?'11,766':'11,783'):(full?'0.42035':'0.41750'))
      }
      await page.screenshot({path:'dist/evaluation/'+name+'-'+width+'.png',fullPage:true})
    }
  }
  await page.goto(server.resolvedUrls.local[0]+'#model-evaluation')
  await capture('Loading','Loading scores…')
  release()
  await capture('Error','Could not load scores')
  response = {json:{}}
  await click('Try again')
  await capture('Empty','No results available')
  response = {json:{...report,intervals:[]}}
  await click('Reload report')
  await capture('Incomplete','Incomplete evaluation')
  response = {json:report}
  await click('Reload report')
  await capture('Shared','278,610 targets')
  await click('Shortfall ↑')
  await capture('Busy','278,610 targets')
  await click('Paired intervals')
  await capture('Intervals','Paired 95% intervals')
  await click('Back to Shared Test')
  await click('Guide')
  await capture('Guide','How to read the scores')
  await click('Close')
  await click('Operational Test')
  await capture('OperationalBusy','280,826 targets')
  await click('MAE ↑')
  await capture('Operational','280,826 targets')
  await click('CPU replay')
  await capture('CPU','9.73 ms')
  await click('Back to Operational Test')
  await click('Guide')
  await capture('OperationalGuide','Coverage comparison')
  await page.keyboard.press('Escape')
  await button('CPU replay').waitFor()
  response = {status:503}
  await page.reload()
  await click('Open saved report')
  await page.getByText('278,610 targets').waitFor()
  assert.deepEqual(errors,[])
  const gallery = await browser.newPage({viewport:{width:1210,height:400}})
  for (const name of frames) {
    await gallery.setContent('<style>body{display:flex;gap:8px;margin:0;background:#ddd}img{width:100%}</style>'+
      widths.map(w=>'<div style="flex:none;width:'+w*.3+'px">'+w+' · '+name+'<img src="data:image/png;base64,'+
        readFileSync('dist/evaluation/'+name+'-'+w+'.png').toString('base64')+'"></div>').join(''))
    await gallery.screenshot({path:'dist/evaluation/'+name+'.png',fullPage:true})
  }
  writeFileSync('dist/evaluation/index.html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Model Evaluation</title><style>body{background:#100f10;color:white;font:16px system-ui;max-width:1210px;margin:auto;padding:20px}img{width:100%}a{color:#ffae87;line-height:3;margin-right:16px}</style><h1>Model Evaluation · Chromium</h1>'+
    frames.map(name=>'<h2>'+name+'</h2>'+widths.map(w=>'<a href="'+name+'-'+w+'.png">'+w+' px</a>').join('')+'<img loading="lazy" alt="'+name+'" src="'+name+'.png">').join(''))
  console.log(frames.length*widths.length,'screens and saved report passed')
} finally {
  await browser?.close()
  await server.close()
}
