import test from 'node:test'
import assert from 'node:assert/strict'
import { timeline } from '../src/features/bandwidth/application/timeline.ts'

test('session timeline aligns UTC hours without filling gaps or future steps', () => {
  const first = {hourStart:'2024-07-10T12:00:00Z', predictedBytes:7, observedBytes:0, reservedBytes:10}
  const third = {...first, hourStart:'2024-07-10T14:00:00Z', observedBytes:14}
  const {peak, slots} = timeline('2024-07-10T14:00:00+02:00', 48, [first,third])
  assert.equal(peak, 14)
  assert.equal(slots.length, 48)
  assert.equal(slots[0]?.observedBytes, 0)
  assert.equal(slots[1], undefined)
  assert.equal(slots[2], third)
  assert.equal(slots[3], undefined)
})

test('an empty or all-zero series has a finite plotting scale', () => {
  const start = '2024-06-02T22:00:00Z'
  assert.equal(timeline(start, 72, []).peak, 1)
  assert.equal(timeline(start, 24, [{hourStart:start, observedBytes:0, reservedBytes:0, predictedBytes:0}]).peak, 1)
})

test('preview compares unrounded congestion with the population target', async () => {
  const {windowCongestion} = await import('../src/features/bandwidth/presentation/format.ts')
  assert.match(windowCongestion(.125,.05), /12.500% .*above the 5% overall target/)
  assert.match(windowCongestion(.01,.01), /equal to/)
  assert.match(windowCongestion(.0071,.01), /below/)
  assert.match(windowCongestion(.050001,.05), /above/)
})
