import { readFile } from 'node:fs/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readCSV, parseCSV, toCSV, validate, features, HOUR } from '../src/features/playground/application/input.ts'
import { predict } from '../src/features/playground/application/predict.ts'
import { historical, observed, splitWindow } from '../src/features/playground/infrastructure/historical.ts'
import replay from '../src/features/forecast/infrastructure/replay.json' with { type:'json' }

const input = historical('128',Date.parse('2024-07-10T12:00Z'))
const csv = toCSV(input)
test('CSV round trip excludes the target and produces 25 features',()=>{
  assert.deepEqual(parseCSV(csv),input)
  assert.equal(features(input).length,25)
  assert.equal(input.rows.at(-1)[0],input.target-HOUR)
  assert.equal(observed(input),565046403)
})
test('rejects invalid columns, mixed institutions, duplicates, invalid timestamps and invalid numbers',()=>{
  for(const bad of [csv.replace('n_bytes','other'),csv.replace(',128,',',8,'),csv+'\n'+csv.split('\n').at(-1),
    csv.replace('T12:00','T12:30'),csv.replace('1046114867',''),csv.replace('1046114867','-3'),csv.replace('0.69,','1.01,')])
    assert.throws(()=>parseCSV(bad))
})
test('CESNET history keeps missing weekly lag as NaN without forcing fallback',()=>{
  const gap = historical('8',Date.parse('2024-06-04T22:00Z'))
  assert.equal(validate(gap,'historical').error,'')
  assert.equal(validate(gap,'historical').count,24)
  assert.ok(Number.isNaN(features(gap,'historical')[2]))
  assert.match(validate(gap).error,/weekly lag/)
  assert.match(validate({...gap,rows:gap.rows.slice(0,-1)},'historical').error,/previous hour/)
})
test('missing weekly lag and absent profile block CSV inference',()=>{
  assert.throws(()=>features({...input,rows:input.rows.slice(1)}))
  assert.throws(()=>features({...input,id:'999999'}))
})
test('model choice selects the corresponding component',()=>{
  const run = m=>predict(features(input),validate(input).sequence,m)
  const auto = run('Auto')
  assert.equal(auto.model,'Fusion 50/50')
  assert.equal(run('LSTM ensemble').bytes,auto.lstm)
  assert.equal(run('XGBoost').bytes,auto.xgb)
  assert.equal(run('Fusion 50/50').bytes,(auto.xgb+auto.lstm)/2)
})
test('gap selects fallback and blocks LSTM',()=>{
  const gap = parseCSV(toCSV(historical('8',Date.parse('2024-06-03T12:00Z'))))
  const v = validate(gap)
  assert.equal(v.count,23)
  assert.equal(predict(features(gap),v.sequence,'Auto').model,'XGBoost Fallback')
  assert.throws(()=>predict(features(gap),v.sequence,'LSTM ensemble'))
})
test('eligible historical forecasts agree with frozen operational outputs within 1 KB',()=>{
  let checked = 0
  for(const r of replay) {
    const sample = historical(r.institutionId,Date.parse(r.hourStart))
    const validation = validate(sample)
    if(validation.error) continue
    const result = predict(features(sample),validation.sequence,'Auto')
    assert.ok(Math.abs(result.bytes-r.predictedBytes)<1000)
    checked++
  }
  assert.equal(checked,3018)
})

test('uploaded CSV template produces the historical prediction', async () => {
  const bytes = await readFile(new URL('../docs/128_complete.csv', import.meta.url))
  const file = new File([bytes], '128_complete.csv', {type:'text/csv'})
  const upload = await readCSV(file)
  assert.deepEqual(upload, input)
  const run = sample => predict(features(sample), validate(sample).sequence, 'Auto')
  assert.deepEqual(run(upload), run(input))
})

test('rejects invalid file types, oversized uploads and a missing final observation', async () => {
  await assert.rejects(readCSV(new File([csv], 'sample.txt')), /CSV file/)
  await assert.rejects(readCSV(new File([new Uint8Array(5*1024*1024+1)], 'big.csv')), /5 MB/)
  await assert.rejects(readCSV(new File([csv.replace('1046114867','')], 'incomplete.csv')), /Row 169/)
})


test('API history keeps the observed target separate from Playground features', () => {
  const target = input.target
  const window = { id: '0', target: target + HOUR, rows: [...input.rows, [target, 123]] }
  const result = splitWindow(window, target)
  assert.equal(result.actual, 123)
  assert.deepEqual(result.input, { ...input, id: '0' })
  assert.equal(splitWindow({ ...window, rows: input.rows }, target).actual, undefined)
  assert.throws(() => splitWindow(window, target + HOUR))
})
