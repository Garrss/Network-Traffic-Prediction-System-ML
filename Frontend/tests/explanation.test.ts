import test from 'node:test'
import assert from 'node:assert/strict'
import { sensitivity, explainsPrediction } from '../src/features/playground/application/explanation.ts'

test('local CSV sensitivity changes only one eligible traffic value at a time', () => {
  const hour = 3600000
  const input = { id: '8', target: 170*hour, rows: [[2*hour, 80], [4*hour, 50], [167*hour, 10], [169*hour, 30]] }
  const original = structuredClone(input)
  const result = sensitivity(input, 120, sample => sample.rows.reduce((sum, row) => sum + row[1]!, 0))
  assert.equal(result.mean, 20)
  assert.deepEqual(result.effects, [{lag:168,change:-60}, {lag:3,change:10}, {lag:1,change:-10}])
  assert.deepEqual(input, original)
})

test('the displayed explanation must reconcile with the selected model and forecast', () => {
  const factors = Array.from({length:25}, (_,i) => ({
    key:String(i), source:'XGBoost' as const, value:null, contributionBytes:2,
  }))
  const e = { factors, referenceCorrectionBytes:-100, numericalErrorBytes:0, floorAdjustmentBytes:20,
    changeBytes:-30, xgbWeight:1, lstmWeight:0, lstmReferenceBytes:null }
  assert.ok(explainsPrediction(e, 30, 0))
  assert.ok(!explainsPrediction(e, 30, 0, 'Fusion 50/50'))
  assert.ok(!explainsPrediction({ ...e, numericalErrorBytes: NaN }, 30, 0))
  assert.ok(!explainsPrediction({ ...e, factors: factors.map(f => ({ ...f, value: Infinity })) }, 30, 0))
  assert.ok(!explainsPrediction(e, 30, 100))
  assert.ok(!explainsPrediction({...e, xgbWeight:.5, lstmWeight:.5}, 30, 0))
  assert.ok(!explainsPrediction({...e, floorAdjustmentBytes:0}, 30, 0))
})
