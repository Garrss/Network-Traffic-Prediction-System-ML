import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../../', import.meta.url))
const read = path => readFileSync(root + path, 'utf8').trim()
const save = (name, data) => writeFileSync(new URL('../src/features/playground/infrastructure/' + name + '.json', import.meta.url), JSON.stringify(data))
const config = JSON.parse(read('data/processed/fixed_fusion_50_50/frozen_config.json'))
function checked({path, sha256}) {
  assert.equal(createHash('sha256').update(readFileSync(root + path)).digest('hex'), sha256)
  return root + path
}
const { learner } = JSON.parse(readFileSync(checked(config.xgboost), 'utf8'))
assert.deepEqual(learner.feature_names, config.xgboost.features)
const trees = learner.gradient_booster.model.trees.map(t => ({
  left: t.left_children, right: t.right_children, missing: t.default_left,
  feature: t.split_indices, value: t.split_conditions,
}))
// Fixed checkpoint layout, verified by the project hashes. Never execute pickle.
const members = config.lstm.members.map(member => {
  const path = checked(member)
  return [128,4096,128,128,32,1].map((size,i) => {
    const bytes = execFileSync('tar', ['-xOf',path,'lstm_residual_gb_24h/data/'+i])
    assert.equal(bytes.length, size * 4)
    return Array.from({length:size}, (_,j) => bytes.readFloatLE(j*4))
  })
})
const holidays = read('data/processed/calendar_by_date.csv').split(/\r?\n/).filter(s=>s.endsWith(',True')).map(s=>s.slice(0,10))
const profiles = {}
const folder = 'Extracted/institutions/agg_1_hour/'
const hours = new Map(read('Extracted/times/times_1_hour.csv').split(/\r?\n/).slice(1).map(line => {
  const [key,time] = line.split(',')
  return [+key, Date.parse(time.replace(' ','T'))]
}))
const history = {}
let count = 0
for (const file of readdirSync(root+folder).filter(s=>/^\d+\.csv$/.test(s))) {
  const id = file.split('.')[0]
  const train = []
  const samples = []
  let prev
  for (const line of read(folder+file).split(/\r?\n/).slice(1)) {
    const a = line.split(',')
    const ms = hours.get(+a[0])
    if (ms < Date.parse('2024-04-21T22:00Z') && ms-prev===3600000) train.push(+a[3])
    prev = ms
    if (['8','128','241'].includes(id) && ms>=Date.parse('2024-05-26T22:00Z'))
      samples.push([ms,...[3,1,2,14,13,16,15].map(i=>a[i]===''?null:+a[i])])
  }
  if (samples.length) history[id] = samples
  train.sort((a,b)=>a-b)
  count += train.length
  profiles[id] = Math.log1p((train[Math.floor((train.length-1)/2)]+train[Math.floor(train.length/2)])/2)
}
assert.equal(count,1316064)
save('history', history)
save('models',{trees,base:JSON.parse(learner.learner_model_param.base_score)[0],members})
save('metadata',{profiles,holidays})
