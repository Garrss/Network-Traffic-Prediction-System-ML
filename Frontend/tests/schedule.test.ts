import { test } from 'node:test'
import assert from 'node:assert/strict'
import { observationSummary, validSchedule, type Detail } from '../src/features/automation/application/schedule.ts'

const rows=[0,1,2].map(i=>({
  runId:i+1,hourStart:new Date(i*3600000).toISOString(),predictedBytes:20,
  model:'XGBoost' as const,observedHours24:24,reservedMbps:1,observedBytes:i===1?null:5,
}))
const job:Detail={
  id:17,id_institution:241,revision:4,status:'running',start:rows[0]!.hourStart,interval_seconds:5,
  hours:24,elapsedHours:3,policy:'XGBoost',limit:.01,nextTarget:null,nextRunAt:null,error:null,rows,skipped:[],
}
test('schedule progress excludes the open hour and distinguishes a missing observation from zero',()=>{
  assert.deepEqual(observationSummary(job),{observations:1,missing:1})
  assert.deepEqual(observationSummary({...job,status:'completed'}),{observations:2,missing:1})
  assert.deepEqual(observationSummary({...job,rows:rows.map(r=>({...r,observedBytes:0}))}),{observations:2,missing:0})
  assert.equal(observationSummary({...job,rows:rows.map(r=>({...r,observedBytes:undefined}))}).observations,undefined)
})
test('reject incorrect schedules and duplicate or overlapping results before updating controls',()=>{
  assert.ok(validSchedule(job,17))
  assert.ok(!validSchedule(job,18))
  assert.ok(!validSchedule({...job,rows:[...rows,rows[0]!]},17))
  assert.ok(!validSchedule({...job,skipped:[{hourStart:job.start,reason:'missing_previous'}]},17))
  assert.ok(!validSchedule({...job,elapsedHours:25},17))
})
