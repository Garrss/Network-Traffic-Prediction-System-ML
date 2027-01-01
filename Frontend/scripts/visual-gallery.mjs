import { readFileSync, statSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const pages = [
  ['forecast','Traffic Forecast','Replay',19],
  ['evaluation','Model Evaluation','Shared',12],
  ['bandwidth','Bandwidth Simulation','Paused',24],
  ['audit','Prediction Playground','Setup',17],
]
const widths = [1440,1280,768,390]
const sections = pages.map(([dir,title,preview,count])=>{
  const html = readFileSync('dist/'+dir+'/index.html','utf8')
  const files = new Set([...html.matchAll(/href="([^"]+)-1440\.png"/g)].map(match=>match[1]))
  assert.equal(files.size,count,title)
  assert.ok(files.has(preview))
  for (const name of files) {
    for(const suffix of ['',...widths.map(w=>'-'+w)]) {
      const path = 'dist/'+dir+'/'+name+suffix+'.png'
      assert.ok(statSync(path).size>1000,path)
      const data = readFileSync(path)
      if (suffix) assert.equal(data.readUInt32BE(16),Number(suffix.slice(1)),path)
    }
  }
  return '<section><h2><a href="'+dir+'/index.html">'+title+' ↗</a></h2><p>'+count+' kondisi · '+count*4+' tangkapan layar</p>'+
    '<a href="'+dir+'/index.html"><img src="'+dir+'/'+preview+'.png" alt="'+title+' pada empat lebar layar"></a>'+
    '<nav>'+widths.map(w=>'<a href="'+dir+'/'+preview+'-'+w+'.png">'+w+' px</a>').join('')+'</nav></section>'
})
writeFileSync('dist/visual-audit.html',`<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CESNET · Audit responsif</title>
<style>body{background:#100f10;color:#f8f6f5;max-width:1210px;margin:auto;padding:4vw;font:16px/1.5 system-ui}
a{color:#ffae87;text-decoration:none}a:hover{text-decoration:underline}
section{border-top:1px solid #453c38;padding:16px 0}img{width:100%;display:block;border-radius:8px}
p{color:#beb7b4}h2{margin-bottom:0}nav{display:flex;gap:24px;flex-wrap:wrap}nav a{padding:12px 0}</style>
<h1>CESNET · Audit responsif</h1><p>Chromium · 72 kondisi · 288 tangkapan layar. Data lokal dan respons API simulasi.
Pilih judul untuk melihat seluruh kondisi atau ukuran untuk membuka gambar penuh.</p>`+sections.join('')+'</html>')
console.log('Verified 288 viewport images and 72 comparison sheets.')
