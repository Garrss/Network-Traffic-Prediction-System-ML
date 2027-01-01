import { comparison } from '../src/features/forecast/application/comparison.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { transition } from '../src/features/automation/application/session.ts'
import type { Session, Action } from '../src/features/automation/domain/session'

const row = (n: number) => ({
  institutionId:'241', hourStart:new Date(n * 3600000).toISOString(),
  predictedBytes:n, observedBytes:5, previousBytes:4, xgbBytes:2, lstmBytes:4,
})
const start = (hours=36): Action => ({
  type:'start', target:0, institution:'241', intervalMs:5000, now:1000,
  source:{saved:true, catalogue:{institutions:[241],hours:[row(0).hourStart,row(hours-1).hourStart]},
    series:new Map([[0,row(0)]])},
})
const running = transition(null,start())!
const due = (session:Session) => transition(session,{type:'due',session})!
const resolve = (session:Session,n:number) => transition(session,{type:'result',session,row:row(n),now:n*5000})!

test('immediate first forecast, frozen remaining time and stale tick',()=>{
  assert.equal(running.history.length,1)
  assert.equal(running.deadline,6000)
  assert.equal(transition(running,start()),running)
  const paused=transition(running,{type:'pause',now:3000})!
  const resumed=transition(paused,{type:'resume',now:20000})!
  assert.equal(resumed.deadline,23000)
  assert.equal(transition(resumed,{type:'due',session:running}),resumed)
})

test('failed hour retried without advancing, duplicating or accepting stale results',()=>{
  const processing=due(running)
  const failed=resolve(processing,2)
  assert.equal(failed.status,'failed')
  assert.equal(failed.target,0)
  const retry=transition(failed,{type:'retry'})!
  assert.equal(retry.retrying,true)
  const next=resolve(retry,1)
  assert.equal(next.source.series.get(3600000)?.predictedBytes,1)
  assert.equal(next.history.length,2)
  assert.equal(transition(next,{type:'result',session:retry,row:row(1),now:9999}),next)
})

test('cancel during read keeps history and protects a restarted session',()=>{
  const pending=due(running)
  const cancelled=transition(pending,{type:'cancel'})!
  assert.equal(cancelled.history.length,1)
  assert.equal(due(cancelled),cancelled)
  const fresh=transition(transition(cancelled,{type:'clear'}),start())
  assert.equal(transition(fresh,{type:'failure',session:pending,error:'stale'}),fresh)
})

test('stop at dataset end or 24 forecasts, whichever comes first',()=>{
  for (const hours of [1,3,24,72]) {
    let session=transition(null,start(hours))!
    for(let n=1;n<Math.min(hours,24);n++) session=resolve(due(session),n)
    assert.equal(session.status,'running')
    session=due(session)
    assert.equal(session.status,'completed')
    assert.equal(session.history.length, Math.min(24,hours))
    assert.equal(due(session),session)
  }
})

test('paused setup waits for resume even with one target, and allows three days',()=>{
  const initial=start(72)
  assert.ok(initial.type==='start')
  for(const hours of [1,24,48,72] as const){
    const saved=transition(null,{...initial, hours, paused:true})!
    assert.equal(saved.history.length,0)
    assert.equal(due(saved),saved)
    let session=transition(saved,{type:'resume',now:30000})!
    assert.equal(session.history.length,1)
    assert.equal(session.total,hours)
    for(let i=1;i<hours;i++) {
      assert.equal(session.deadline,30000+i*5000)
      const pending=due(session)
      session=transition(pending,{type:'result',session:pending,row:row(i),now:session.deadline})!
    }
    assert.equal(session.status,'running')
    session=due(session)
    assert.equal(session.status,'completed')
    assert.equal(session.history.length,hours)
  }
})

test('manual step pauses after retry and starts a fresh interval on resume',()=>{
  const step = {type:'step',now:1500} as const
  assert.equal(transition(running,step),running)
  const paused = transition(running,{type:'pause',now:1200})!
  const reading = transition(paused,step)!
  assert.equal(transition(reading,step),reading)
  const failed = transition(reading,{type:'failure',session:reading,error:'missing'})!
  const next = resolve(transition(failed,{type:'retry'})!,1)
  assert.equal(next.status,'paused')
  assert.equal(next.history.length,2)
  assert.equal(transition(next,{type:'resume',now:10000})!.deadline,15000)
})

test('first manual step from a saved schedule reveals only its first hour',()=>{
  const initial = start()
  if (initial.type !== 'start') throw Error()
  const saved = transition(null,{...initial,paused:true})
  const first = transition(saved,{type:'step',now:2000})!
  assert.equal(first.history.length,1)
  assert.equal(first.status,'paused')
  assert.equal(first.target,0)
})

test('XGBoost replay preserves original Fusion forecasts for comparison',()=>{
  const initial=start()
  assert.ok(initial.type==='start')
  const first=transition(null,{...initial,source:{...initial.source,xgbOnly:true}})!
  const second=resolve(due(first),1)
  assert.deepEqual(second.history.map(r=>r.predictedBytes),[2,2])
  assert.deepEqual(second.history.map(r=>r.fusionBytes),[0,1])
  assert.equal(second.source.series.get(0)?.predictedBytes,0)
})

test('comparison suppresses future values even when reviewing a finished replay',()=>{
  const first=transition(null,start(1))!
  assert.equal(comparison(first).points[0]?.actual,undefined)
  assert.equal(comparison(first).mae,undefined)
  const done=due(first)
  assert.equal(comparison(done).count,1)
  assert.equal(comparison(done).rmse,5)
  assert.equal(comparison(done,3599999).count,0)
  assert.equal(comparison(done,3600000).count,1)
})
test('zero is observed, missing is excluded, errors use unrounded bytes',()=>{
  const state=resolve(due(running),1)
  const history=[{...row(0),observedBytes:0,predictedBytes:0.44},{...row(1),observedBytes:NaN}]
  const result=comparison({...state,history,status:'completed'})
  assert.equal(result.count,1)
  assert.equal(result.mae,.44)
  assert.equal(result.points[1]?.error,undefined)
  assert.equal(result.points[1]?.pending,false)
})

test('retry once pauses after one result and automatic resume clears manual stepping',()=>{
  const processing=due(running)
  const failed=transition(processing,{type:'failure',session:processing,error:'offline'})!
  const once=transition(failed,{type:'retry',once:true})!
  assert.equal(resolve(once,1).status,'paused')
  const again=transition(once,{type:'failure',session:once,error:'offline'})!
  assert.equal(again.history.length,1)
  const resume=transition(again,{type:'retry',once:false})!
  assert.equal(resolve(resume,1).status,'running')
  assert.equal(transition(resume,{type:'result',session:once,row:row(1),now:5000}),resume)
})
