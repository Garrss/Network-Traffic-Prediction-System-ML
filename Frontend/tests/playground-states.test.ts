import test from 'node:test'
import assert from 'node:assert/strict'
import { transition, type Run } from '../src/features/playground/application/run.ts'
import { validate } from '../src/features/playground/application/input.ts'
import { historical, observed } from '../src/features/playground/infrastructure/historical.ts'

const ready: Run = {status:'ready', choice:'Auto'}
const running = transition(ready,{type:'start'})
const result = {model:'Fusion 50/50',bytes:2,lstm:1,xgb:3} as const

test('cancellation discards a late result and keeps the choice',()=>{
  const cancelled = transition(running,{type:'cancel'})
  assert.equal(cancelled.status,'cancelled')
  assert.equal(transition(cancelled,{type:'success',result}),cancelled)
  assert.deepEqual(transition(cancelled,{type:'start'}),running)
})
test('retry clears failure and choosing another model clears the previous result',()=>{
  const failure = transition(running,{type:'failure',message:'Failed'})
  assert.equal(failure.status,'failed')
  const retry = transition(failure,{type:'start'})
  assert.deepEqual(retry,running)
  const complete = transition(retry,{type:'success',result})
  assert.equal(complete.status,'complete')
  assert.deepEqual(transition(complete,{type:'choose',choice:'XGBoost'}),{status:'ready',choice:'XGBoost'})
  assert.deepEqual(transition(complete,{type:'start'}),running)
})
test('running locks the model and non-finite output never reaches the result card',()=>{
  assert.equal(transition(running,{type:'choose',choice:'XGBoost'}),running)
  assert.equal(transition(running,{type:'success',result:{...result,bytes:NaN}}).status,'failed')
})
test('historical examples distinguish complete, fallback, missing weekly lag and unavailable target',()=>{
  const full = historical('128',Date.parse('2024-07-10T12:00Z'))
  const gap = historical('8',Date.parse('2024-06-03T12:00Z'))
  assert.equal(validate(full).count,24)
  assert.equal(validate(gap).count,23)
  assert.equal(validate(gap).error,'')
  assert.match(validate({...full,rows:full.rows.slice(1)}).error,/weekly lag/)
  assert.equal(observed(historical('128',Date.parse('2024-07-14T22:00Z'))),undefined)
})
