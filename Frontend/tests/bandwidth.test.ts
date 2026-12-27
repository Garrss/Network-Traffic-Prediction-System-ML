import assert from 'node:assert/strict'
import test from 'node:test'
import { matchedWaste, selectScenario } from '../src/features/bandwidth/application/simulation.ts'
import report from '../src/features/bandwidth/infrastructure/report.json' with { type: 'json' }

for (const [population, limit, rate, waste] of [
  ['shared', 0.05, '5.144', 907296],
  ['shared', 0.01, '0.715', 1516583],
  ['operational', 0.05, '5.169', 907753],
  ['operational', 0.01, '0.710', 1521411],
] as const) {
  test(`${population} ${limit * 100}% memakai kebijakan dan populasi yang sesuai`, () => {
    const { scenario, fusion, winner } = selectScenario(report, population, limit)
    assert.equal(scenario.targets, population === 'shared' ? 278610 : 280826)
    assert.equal(scenario.rows.length, population === 'shared' ? 7 : 5)
    assert.equal(winner.policy, limit === .05 ? 'fusion' : 'xgboost')
    assert.equal(scenario.calibration <= limit, limit === .05)
    assert.equal(winner.rate <= limit, limit === .01)
    assert.equal((fusion.rate * 100).toFixed(3), rate)
    assert.equal(Math.round(fusion.waste), waste)
    for (const r of scenario.rows) {
      assert.ok(r.shortfall >= r.busyShortfall)
      assert.ok(r.reserved >= r.waste)
    }
  })
}

test('estimasi Matched Waste memakai kurva uji dan skala yang sama', () => {
  const { panels, scale } = matchedWaste(report)
  for (const p of panels) {
    assert.equal(p.rows.length, 7)
    assert.equal(p.best.policy, 'xgboost')
    assert.ok(p.rows.every(r => r.waste <= scale))
    assert.equal(Math.round(p.difference), p.limit === .01 ? 43541 : 5087)
  }
})
