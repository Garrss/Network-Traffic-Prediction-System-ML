import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const rows = JSON.parse(readFileSync('src/features/forecast/infrastructure/replay.json','utf8'))
const hours = [...new Set(rows.map(r => r.hourStart))].sort()
const server = await preview({configFile:false, preview:{host:'127.0.0.1', port:0}})
let browser
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ reducedMotion:'reduce' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(5000)
  let offline = false
  let release
  const pending = new Promise(resolve => { release = resolve })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (!url.hostname.startsWith('127.')) return route.abort()
    if (!url.pathname.startsWith('/api/')) return route.continue()
    if (offline) return route.fulfill({status:503})
    if (url.pathname.endsWith('/institutions')) return route.fulfill({json:{institutions:[8,128,241],hours}})
    if (url.pathname.endsWith('/forecasts')) {
      await pending
      const json = rows.filter(r => r.institutionId === url.searchParams.get('id_institution')).map(r => ({
        ...r, fallback:r.lstmBytes === null, fusionBytes:r.lstmBytes === null ? null : r.predictedBytes,
        gruBytes:r.lstmBytes === null ? null : 19200000,
      }))
      return route.fulfill({json})
    }
    return route.fulfill({json:[]})
  })
  const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).click()
  const choose = async name => { await click('Filters'); await click(name) }
  const frames = []
  const widths = [1440,1280,768,390]
  async function capture(name, expected) {
    await page.getByText(expected,{exact:true}).first().waitFor()
    frames.push(name)
    if (!process.argv.includes('--snapshot')) return
    for (const width of widths) {
      await page.setViewportSize({width,height:width===1440?1144:900})
      await page.evaluate(() => { window.scrollTo(0,0); return document.fonts.ready })
      await page.mouse.move(0,0)
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width,name)
      await page.screenshot({path:'dist/forecast/'+name+'-'+width+'.png',fullPage:true})
    }
  }
  await page.goto(server.resolvedUrls.local[0]+'#traffic-forecast')
  await page.getByRole('region',{name:'Replay settings'}).waitFor()
  await capture('Loading','Loading forecasts…')
  release()
  await capture('Replay','0.0221')
  await click('Inspect target')
  await capture('Tooltip','Hide tooltip')
  await click('Hide tooltip')
  await click('Details')
  await capture('Details','Forecast details')
  await click('Close')
  await click('Advance 1 hour')
  await capture('Outcome','Absolute error · GB')
  await click('Next target')
  await capture('Next','15:00–16:00 CEST')
  await click('Filters')
  await capture('Filters','Choose a replay')
  await click(/241.*10 Jul.*14:00/)
  await click('Mbps')
  await capture('Mbps','Average throughput')
  await click('Details')
  await capture('MbpsDetails','Forecast details')
  await click('Close')
  await click('Advance 1 hour')
  await capture('MbpsOutcome','Absolute error · Mbps')
  await click('GB / hour')
  await choose(/8.*3 Jun.*14:00/)
  for (const unit of ['GB','Mbps']) {
    if (unit==='Mbps') await click(unit)
    const prefix = unit==='GB' ? 'Fallback' : 'FallbackMbps'
    await capture(prefix,'XGBoost Fallback')
    await click('Details')
    await capture(prefix+'Details','XGBoost · 100%')
    await click('Close')
    await click('Advance 1 hour')
    await capture(prefix+'Outcome','Absolute error · '+unit)
    await click('Restart replay')
  }
  await click('GB / hour')
  await choose(/8.*3 Jun.*02:00/)
  await capture('Empty','No forecast for this hour')
  await click('Reset filters')
  await choose('Missing hour')
  await capture('Gap','09:00 missing · Line interrupted')
  await choose('Service error')
  await capture('Error','Forecasts unavailable')
  await click('Retry')
  await page.getByText('Advance 1 hour').waitFor()
  await click('Filters')
  await page.getByText('Custom replay').click()
  await page.getByRole('combobox',{name:'Institution'}).selectOption('128')
  await click('Apply filters')
  await click('Mbps')
  await page.getByText('1.5518',{exact:true}).first().waitFor()
  offline = true
  await page.reload()
  await click('Open saved replay')
  await page.getByText('0.0221',{exact:true}).first().waitFor()
  assert.deepEqual(errors,[])
  assert.equal(frames.length,19)
  console.log('Passed',frames.join(', '),'and offline replay')
  if (process.argv.includes('--snapshot')) {
    const gallery = await browser.newPage({viewport:{width:1210,height:400}})
    const sections = []
    for (const name of frames) {
      await gallery.setContent('<style>body{display:flex;gap:8px;margin:0;background:#ddd}img{width:100%}</style>' +
        widths.map(width => '<div style="flex:none;width:' + width*.3 + 'px">' + width + ' · ' + name + '<img src="data:image/png;base64,' +
          readFileSync('dist/forecast/' + name + '-' + width + '.png').toString('base64') + '"></div>').join(''))
      await gallery.screenshot({path:'dist/forecast/'+name+'.png',fullPage:true})
      sections.push('<h2>'+name+'</h2>'+widths.map(w=>'<a href="'+name+'-'+w+'.png">'+w+' px</a>').join(' ')+'<img loading="lazy" alt="'+name+'" src="'+name+'.png">')
    }
    writeFileSync('dist/forecast/index.html','<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Traffic Forecast</title><style>body{background:#100f10;color:white;font:16px system-ui;max-width:1210px;margin:auto;padding:20px}img{display:block;width:100%}a{color:#ffae87;line-height:3;margin-right:16px}</style><h1>Traffic Forecast · Chromium</h1>Data uji lokal. Nilai GRU disimulasikan.'+sections.join(''))
  }
} finally {
  await browser?.close()
  await server.close()
}
