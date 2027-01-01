import test from 'node:test'
import assert from 'node:assert/strict'
import { historical } from '../src/features/playground/infrastructure/historical.ts'
import { csvForecast } from '../src/features/playground/application/csvForecast.ts'
import { firstTarget,appendObservations } from '../src/features/playground/application/csvReplay.ts'
import { comparison } from '../src/features/forecast/application/comparison.ts'
import { transition } from '../src/features/automation/application/session.ts'
import { sessionModel,sessionSource } from '../src/features/automation/application/context.ts'
import { reservations,mbps } from '../src/features/bandwidth/application/reservation.ts'

const hour=3600000
const input=historical('128',Date.UTC(2024,6,10,12))
const target=firstTarget(input)
const row=csvForecast(input,target,'LSTM ensemble')
const session=transition(null,{type:'start',target,intervalMs:5000,now:0,institution:input.id,
  source:{saved:true,csv:{input,choice:'LSTM ensemble'},catalogue:{hours:[row.hourStart],institutions:[128]},series:new Map([[target,row]])}})!

test('single available CSV window waits for observations and never uses CESNET demo calibration',()=>{
  assert.equal(session.status,'waiting')
  assert.equal(sessionSource(session),'Local CSV Replay')
  assert.equal(sessionModel(session),'LSTM ensemble')
  assert.equal(row.predictedBytes,row.lstmBytes)
  assert.equal(comparison(session).count,0)
  assert.equal(reservations(session).margin,undefined)
  assert.equal(reservations(session).policies[5].rows[0]?.reserved,row.fusionBytes!*3)
  assert.equal(mbps(450000000),'1.00000')
})

test('extending the file preserves earlier results and reveals actuals only after the next prediction',()=>{
  const updated=appendObservations(input,historical('128',target+hour))
  const extended=transition(session,{type:'extend',session,input:updated,now:5000})!
  assert.equal(extended.total,2)
  const pending=transition(extended,{type:'due',session:extended})!
  assert.equal(comparison(pending).points[0]?.pending,true)
  const next=csvForecast(updated,target+hour,'LSTM ensemble')
  const result=transition(pending,{type:'result',session:pending,row:next,now:10000})!
  const view=comparison(result)
  assert.equal(view.count,1)
  assert.equal(view.points[0]?.actual,next.previousBytes)
  assert.equal(view.points[1]?.actual,undefined)
  assert.equal(result.history[0]?.csvResult,row.csvResult)
  assert.equal(view.mae,Math.abs(row.predictedBytes-next.previousBytes))
  assert.equal(view.rmse,view.mae)
  assert.equal(view.wape,view.mae!/next.previousBytes)
  assert.equal(reservations(result).policies[5].evaluated,1)
  assert.equal(transition(result,{type:'extend',session,input:updated,now:11000}),result)
})

test('zero demand has a defined absolute error and undefined WAPE',()=>{
  const evaluated=comparison({...session,source:{...session.source,csv:undefined},status:'completed',history:[{...row,observedBytes:0}]})
  assert.equal(evaluated.mae,row.predictedBytes)
  assert.equal(evaluated.wape,undefined)
})
