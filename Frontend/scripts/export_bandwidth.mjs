import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const base = new URL('../../reports/tables/bandwidth_reservations_t4/', import.meta.url)
const read = file => readFileSync(new URL(file, base), 'utf8')
// The archived reports use plain identifiers and numeric fields without quoting.
function csv(file) {
  const [header, ...lines] = read(file + '.csv').trim().split(/\r?\n/)
  const keys = header.split(',')
  return lines.map(line => {
    const values = line.split(',')
    assert.equal(values.length, keys.length)
    return Object.fromEntries(keys.map((key, i) => [key, values[i]]))
  })
}
const checks = csv('validation_check')
const calibration = csv('validation_calibration_curve')
const test = csv('test_allocation_scores')
const plan = JSON.parse(read('allocation_plan.json'))
const policies = ['fusion', 'fusion_floor', 'hybrid', 'xgboost', 'lstm', 'persistence', 'static']
const scenarios = []
for (const limit of plan.limits) {
  const winner = plan.calibration_winners[limit]
  const check = checks.find(r => +r.limit === limit && r.policy === winner)
  const fit = calibration.find(r => r.candidate === check.candidate)
  for (const population of ['shared', 'operational']) {
    const source = test.filter(r => r.population === population && +r.limit === limit)
    const rows = source.filter(r => r.segment === 'overall').map(r => {
      const busy = source.find(b => b.segment === 'busy' && b.candidate === r.candidate)
      assert.equal(r.within_limit === 'True', +r.congestion <= limit)
      assert.ok(policies.includes(r.policy))
      return {
        policy: r.policy, rate: +r.congestion, busyRate: +busy.congestion,
        reserved: +r.reserved_gb, waste: +r.waste_gb, shortfall: +r.shortfall_gb,
        busyShortfall: +busy.shortfall_gb, margin: r.margin, parameter: +r.parameter, gamma: +r.gamma,
      }
    }).sort((a, b) => policies.indexOf(a.policy) - policies.indexOf(b.policy))
    assert.equal(new Set(rows.map(r => r.policy)).size, population === 'shared' ? 7 : 5)
    assert.equal(source.find(r => r.policy === winner).candidate, check.candidate)
    scenarios.push({ population, limit, winner, calibration: +fit.congestion, validation: +check.congestion,
      targets: +source.find(r => r.segment === 'overall').targets,
      busyTargets: +source.find(r => r.segment === 'busy').targets, rows })
  }
}
const matched = csv('post_hoc_v2/matched_congestion').filter(r => r.split === 'Test')
  .map(r => ({ policy: r.policy, limit: +r.limit, waste: +r.interpolated_waste_gb }))
assert.equal(matched.length, 14)
const output = new URL('../src/features/bandwidth/infrastructure/report.json', import.meta.url)
writeFileSync(output, JSON.stringify({ scenarios, matched }, (_, value) => {
  if (typeof value === 'number') assert.ok(Number.isFinite(value))
  return value
}, 2) + '\n')
