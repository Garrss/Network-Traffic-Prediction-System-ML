import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appendObservations,firstTarget,windowFor} from '../src/features/playground/application/csvReplay.ts'
import {HOUR,validate} from '../src/features/playground/application/input.ts'
import {historical} from '../src/features/playground/infrastructure/historical.ts'

const target=Date.parse('2024-07-10T12:00Z')
const first=historical('128',target)
const next=historical('128',target+5*HOUR)
const merged=appendObservations(first,next)

test('173 rows give six targets using only earlier observations',()=>{
  assert.equal(merged.rows.length,173)
  assert.equal(firstTarget(merged),target)
  for(let i=0;i<=5;i++){
    const t=target+i*HOUR
    const sample=windowFor(merged,t)
    assert.deepEqual(sample,historical('128',t))
    assert.equal(sample.rows.at(-1)![0],t-HOUR)
    assert.equal(validate(sample).error,'')
  }
})

test('reject changed overlaps, wrong institutions, stale and discontinuous updates',()=>{
  assert.throws(()=>appendObservations(first,{...next,id:'241'}),/institution/)
  assert.throws(()=>appendObservations(first,first),/No new/)
  assert.throws(()=>appendObservations(first,{...next,rows:next.rows.slice(-3)}),/Missing/)
  const changed=structuredClone(next)
  changed.rows[1]![1]=-1
  assert.throws(()=>appendObservations(first,changed),/Conflicting/)
  assert.deepEqual(appendObservations(first,{...next,rows:next.rows.slice(-5)}),merged)
})

test('validation checks each new window for missing weekly and recent hours',()=>{
  const gap={...merged,rows:merged.rows.filter((_,i)=>i!==1 && i!==164)}
  assert.equal(validate(windowFor(gap,target)).count,23)
  assert.match(validate(windowFor(gap,target+HOUR)).error,/weekly lag/)
})
