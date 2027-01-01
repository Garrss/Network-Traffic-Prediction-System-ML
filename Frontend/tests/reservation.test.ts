import test from 'node:test'
import assert from 'node:assert/strict'
import { reservations, estimateMargin, mbps } from '../src/features/bandwidth/application/reservation.ts'
import { transition } from '../src/features/automation/application/session.ts'
import type { HourlyForecast } from '../src/features/forecast/domain/forecast'

const start=Date.UTC(2024,6,10,12)
const hour=3600000
function row(i:number,observedBytes:number):HourlyForecast {
  return {institutionId:'241',hourStart:new Date(start+i*hour).toISOString(),observedBytes,
    predictedBytes:20,previousBytes:10,xgbBytes:30,lstmBytes:10}
}
const history=[row(0,90),row(1,10)]
const series=new Map([row(-1,45),...history].map(r=>[Date.parse(r.hourStart),r]))
const source={saved:false,series,catalogue:{hours:history.map(r=>r.hourStart),institutions:[241]}}
const session=transition(null,{type:'start',source,target:start,institution:'241',intervalMs:5000,now:0})!

test('margin excludes other institutions and replay observations',()=>{
  const mixed=new Map(series).set(start-2*hour,{...row(-2,999),institutionId:'8'})
  assert.equal(estimateMargin(mixed,start,'241'),15)
  assert.equal(estimateMargin(mixed,start-2*hour,'241'),undefined)
  assert.equal(reservations(session).margin,15)
  assert.equal(reservations({...session,source:{...source,saved:true}}).margin,323701000)
  assert.equal(mbps(176436000),'0.39208')
})

test('pending hours do not reveal traffic or contribute to totals',()=>{
  const first=reservations(session)
  assert.equal(first.policies[5].rate,undefined)
  assert.equal(first.policies[5].rows[0]!.actual,undefined)
  assert.equal(first.policies[1].rows[0]!.delta,undefined)
  const next={...session,history,target:start+hour}
  const current=reservations(next)
  assert.equal(current.policies[5].shortfall,30)
  assert.equal(current.policies[5].rate,100)
  assert.equal(current.policies[1].shortfall,45)
  assert.equal(current.policies[1].waste,0)
  assert.deepEqual(reservations(next,start),first)
  const final=reservations({...next,status:'completed'})
  assert.equal(final.policies[5].rate,50)
  assert.equal(final.policies[5].waste,50)
  assert.equal(final.policies[1].waste,35)
})

test('alternative policy uses the original fusion value and handles missing margins and observations',()=>{
  const xgb={...session,source:{...source,series:new Map(),xgbOnly:true},
    history:[{...row(0,NaN),predictedBytes:30,fusionBytes:20}],status:'completed' as const}
  const {policies}=reservations(xgb)
  assert.equal(policies[5].rows[0]!.reserved,60)
  assert.equal(policies[1].rows[0]!.reserved,undefined)
  assert.equal(policies[5].evaluated,0)
  assert.equal(policies[1].rate,undefined)
})
