import test from 'node:test'
import assert from 'node:assert/strict'
import { treeEffects, localExplanation, gradient } from '../src/features/playground/application/localExplanation.ts'
import { residualBytes } from '../src/features/playground/application/predict.ts'
import models from '../src/features/playground/infrastructure/models.json' with { type:'json' }
import rows from '../src/features/forecast/infrastructure/replay.json' with { type:'json' }

test('TreeSHAP splits interactions and respects repeated splits and missing branches',()=>{
  // Output 8 only if both features are present. First feature is tested twice.
  const tree={left:[1,-1,3,-1,5,-1,-1],right:[2,-1,4,-1,6,-1,-1],
    value:[1,0,2,0,1,0,8],feature:[0,0,0,0,1,0,0],missing:[1,0,1,0,1,0,0]}
  const effects=new Float64Array(2)
  treeEffects(tree,new Float32Array([3,3]),new Float32Array([NaN,0]),effects)
  assert.deepEqual([...effects],[4,4])
})

test('LSTM residual gradient agrees with central differences',()=>{
  const sequence=Array.from({length:24},(_,i)=>1e8+i*1e7)
  const weights=models.members[0]!
  const grad=gradient(sequence,weights)
  for(const i of [0,12,20,23]){
    const value=(delta:number)=>residualBytes(sequence.map((v,j)=>i===j?v+delta:v),weights)
    const diff=(value(1e6)-value(-1e6))/2e6
    assert.ok(Math.abs(diff-grad[i]!)<0.001)
  }
})

test('Fusion weights TreeSHAP once and reconciles to the saved hour without its actual',()=>{
  const row=rows.find(r=>r.institutionId==='241' && r.hourStart.startsWith('2024-07-10T12'))!
  const fusion=localExplanation({...row,observedBytes:NaN},true)
  const xgb=localExplanation({...row,predictedBytes:row.xgbBytes},false)
  assert.equal(fusion.factors.length,49)
  assert.equal(xgb.factors.length,25)
  xgb.factors.forEach((f,i)=>assert.equal(fusion.factors[i]!.contributionBytes,f.contributionBytes/2))
  assert.ok(Math.abs(fusion.numericalErrorBytes)<100)
  assert.ok(fusion.factors.some(f=>f.contributionBytes<0))
  assert.ok(fusion.factors.some(f=>f.contributionBytes>0))
  assert.throws(()=>localExplanation({...row,predictedBytes:row.predictedBytes+10000},true))
})

test('incomplete history uses only XGBoost contributions',()=>{
  const row=rows.find(r=>r.lstmBytes===null)!
  const e=localExplanation(row,false)
  assert.equal(e.lstmWeight,0)
  assert.equal(e.lstmReferenceBytes,null)
  assert.ok(e.factors.every(f=>f.source==='XGBoost'))
})
