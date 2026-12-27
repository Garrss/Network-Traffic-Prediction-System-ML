import assert from 'node:assert/strict'
import test from 'node:test'
import { compare } from '../src/features/evaluation/application/compare.ts'
import report from '../src/features/evaluation/infrastructure/report.json' with { type: 'json' }

test('peringkat shared memisahkan pemenang MAE dan busy shortfall', () => {
  const shared = compare({ ...report.shared, scores: report.shared.scores.toReversed() })
  assert.equal(shared.ranked.length, 6)
  assert.equal(shared.accuracy.model, 'fusion_50_50')
  assert.equal(shared.accuracy.mae.toFixed(5), '0.42035')
  assert.equal(shared.improvement.toFixed(2), '19.08')
  assert.equal(shared.busy.model, 'previous_hour')
  assert.equal(Math.round(shared.difference), 1609)
})

test('operational memasukkan fallback tanpa mencampur target shared', () => {
  const operational = compare(report.operational)
  assert.equal(report.shared.targets, 278610)
  assert.equal(report.operational.targets, 280826)
  assert.equal(report.operational.targets - report.shared.targets, report.fallbacks)
  assert.equal(operational.ranked.length, 3)
  assert.equal(operational.accuracy.mae.toFixed(5), '0.41750')
  assert.equal(operational.accuracy.model, 'fusion_50_50_fallback_xgb')
})

test('interval berpasangan menggunakan selisih Fusion dikurangi referensi', () => {
  const { accuracy, ranked } = compare(report.shared)
  assert.equal(report.intervals.length, 2)
  for (const pair of report.intervals) {
    const reference = ranked.find(row => row.model === pair.reference)!
    for (const key of ['mae', 'shortfall'] as const) {
      const { low, delta, high } = pair[key]
      assert.ok(Math.abs(accuracy[key] - reference[key] - delta) < 1e-8)
      assert.ok(low <= delta && delta <= high)
    }
  }
})
