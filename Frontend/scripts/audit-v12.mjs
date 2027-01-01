import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {viewports} from './viewports.mjs'

// Run after setup.mjs and integration.mjs --snapshot against the same build.
const states = {
  setup:'Automatic setup',playground:'Prediction Playground',modes:'Prediction modes',
  choose:'Upload CSV',validation:'Validation',player:'Local CSV replay',
  forecast:'Traffic Forecast',xai:'Explanation',compare:'Prediction vs Actual',
  evaluation:'Session metrics',reservation:'Bandwidth reservation',cancel:'Cancel demo'
}
const panels = Object.entries(states).map(([name,title])=>{
  const links=viewports.map(([width,height])=>{
    const path=name+'-'+width+'.png'
    const data=readFileSync('dist/'+path)
    assert.equal(data.readUInt32BE(16),width,path)
    assert.equal(data.readUInt32BE(20),height,path)
    return '<a href="'+path+'">'+width+'</a>'
  })
  return '<article><h2>'+title+'</h2><a href="'+name+'-1280.png"><img loading="lazy" alt="'+title+' 1280" src="'+name+'-1280.png"></a><nav>'+links.join(' ')+'</nav></article>'
})
writeFileSync('dist/audit-v12.html',`<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>CESNET · Audit v1.2</title>
<style>body{background:#100f10;color:white;font:16px system-ui;margin:2vw}main{display:grid;gap:20px;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr))}article{background:#1c1a1a;padding:16px;border-radius:12px}img{width:100%;height:auto}a{color:#ffae87}nav{display:flex;flex-wrap:wrap}nav a{padding:12px 8px}h2{font-size:18px}</style>
<h1>CESNET · Audit v1.2</h1><p>Chromium · Data demo dan API simulasi. Pilih lebar layar untuk membuka gambar asli. Tangkapan ini menunjukkan viewport awal.</p><main>${panels.join('')}</main></html>`)
console.log(panels.length * viewports.length, 'viewport screenshots verified')
