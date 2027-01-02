import { serverComparison } from '../src/features/forecast/application/comparison.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recoveryDelay, acceptsSnapshot, observationSummary, validSchedule, type Detail } from '../src/features/automation/application/schedule.ts'

const rows=[0,1,2].map(i=>({
  runId:i+1,hourStart:new Date(i*3600000).toISOString(),predictedBytes:20,
  model:'XGBoost' as const,observedHours24:24,reservedBytes:450000000,reservedMbps:1,observedBytes:i===1?null:5,
}))
const job:Detail={
  id:17,sessionKey:'local-17',id_institution:241,revision:4,status:'running',start:rows[0]!.hourStart,interval_seconds:5,
  hours:24,elapsedHours:3,policy:'XGBoost',limit:.01,nextTarget:null,nextRunAt:null,error:null,rows,skipped:[],
}
test('server identity, monotonic progress, gaps and final observations',()=>{
  assert.ok(acceptsSnapshot(job,job))
  assert.ok(!acceptsSnapshot({...job,sessionKey:'neon-17'},job))
  assert.ok(!acceptsSnapshot({...job,revision:3},job,job))
  assert.ok(!acceptsSnapshot({...job,elapsedHours:4},job))
  assert.ok(!acceptsSnapshot({...job,rows:rows.map(r=>({...r,runId:r.runId+10}))},job,job))
  assert.ok(acceptsSnapshot({...job,rows:rows.slice(1),skipped:[{hourStart:job.start,reason:'missing_previous'}]},job))
  const open={...job,rows:rows.map(r=>({...r,observedBytes:undefined}))}
  assert.ok(acceptsSnapshot(job,job,open))
  assert.ok(!acceptsSnapshot(open,job,job))
})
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

test('server statuses take precedence over completion and skipped hours',()=>{
  const done:Detail={...job,status:'completed',rows:[
    {...rows[0]!,observationStatus:'available',observedBytes:0},
    {...rows[1]!,observationStatus:'missing'},
    {...rows[2]!,observationStatus:'pending',observedBytes:undefined},
  ]}
  assert.ok(validSchedule(done,17))
  assert.deepEqual(observationSummary(done),{observations:1,missing:1})
  assert.deepEqual(observationSummary({...done,status:'paused',rows:done.rows.slice(0,2)}),{observations:1,missing:1})
  assert.ok(!validSchedule({...done,rows:[{...rows[0]!,observationStatus:'pending'}]},17))
})

test('server comparison orders UTC hours, excludes unreleased pairs and checks errors',()=>{
  const sample:Detail={...job,rows:[
    {...rows[2]!,observationStatus:'pending',observedBytes:undefined},
    {...rows[1]!,observationStatus:'missing'},
    {...rows[0]!,observationStatus:'available',observedBytes:0,errorBytes:20,absoluteErrorBytes:20},
  ],comparison:{evaluatedHours:1,maeBytes:20,rmseBytes:20,wape:null}}
  const result=serverComparison(sample)
  assert.ok(result.consistent)
  assert.deepEqual(result.points.map(p=>p.error),[20,undefined,undefined])
  assert.equal(result.wape,undefined)
  assert.equal(result.count,1)
  assert.ok(!serverComparison({...sample,rows:sample.rows.slice(0,2)}).consistent)
  assert.ok(!serverComparison({...sample,rows:sample.rows.map(r=>({...r,errorBytes:-20}))}).consistent)
})
test('server comparison includes underestimates without filling skipped hours',()=>{
  const result=serverComparison({...job,rows:[
    {...rows[0]!,observationStatus:'available',observedBytes:30},
    {...rows[2]!,observationStatus:'available',observedBytes:0},
  ],skipped:[{hourStart:rows[1]!.hourStart,reason:'missing_previous'}]})
  assert.deepEqual(result.points.map(p=>p.error),[-10,20])
  assert.equal(result.mae,15)
  assert.equal(result.rmse,Math.sqrt(250))
  assert.equal(result.wape,1)
  assert.equal(serverComparison({...job,rows:[]}).mae,undefined)
})


test('temporary read recovery is bounded and honors server cooldowns',()=>{
  assert.deepEqual([0,1,2,3].map(n=>recoveryDelay(n)),[2000,4000,8000,null])
  assert.equal(recoveryDelay(0,'5'),5000)
  assert.equal(recoveryDelay(1,'1'),4000)
  assert.equal(recoveryDelay(0,'invalid'),2000)
  assert.equal(recoveryDelay(0,'120'),null)
})

test('malformed snapshots cannot replace the last good session',()=>{
  for(const change of [{rows:[null]},{skipped:[null]},{evaluation:{deployed:[null],shared:[]}},
    {rows:rows.map(r=>({...r,reservedBytes:-1}))}]) {
    assert.equal(acceptsSnapshot({...job,...change} as Detail,job,job),false)
  }
})
