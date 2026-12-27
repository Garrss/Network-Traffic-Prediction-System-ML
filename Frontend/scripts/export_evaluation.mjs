import { readFileSync, writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const tables = new URL('../../reports/tables/', import.meta.url)
const read = path => readFileSync(new URL(path, tables), 'utf8')

// These three exports contain only unquoted identifiers and numeric fields.
function records(name) {
  const [header, ...lines] = read('fixed_fusion_test/' + name + '.csv').trim().split(/\r?\n/)
  const keys = header.split(',')
  return lines.map(line => {
    const values = line.split(',')
    assert.equal(values.length, keys.length)
    return Object.fromEntries(keys.map((key, i) => {
      if (['forecast', 'reference', 'metric'].includes(key)) return [key, values[i]]
      assert.ok(values[i] && Number.isFinite(Number(values[i])), key)
      return [key, Number(values[i])]
    }))
  })
}

function population(name, count) {
  const rows = records(name + '_scores')
  assert.equal(rows.length, count)
  assert.equal(new Set(rows.map(r => r.forecast)).size, count)
  const { shared_targets: targets, busy_targets: busy, institutions } = rows[0]
  const scores = rows.map(row => {
    assert.deepEqual([row.shared_targets, row.busy_targets, row.institutions], [targets, busy, institutions])
    return {
      model: row.forecast, mae: row.mae_gb, rmse: row.rmse_gb, wape: row.wape_pct,
      bias: row.forecast_bias_pct, busyBias: row.busy_bias_pct, shortfall: row.busy_shortfall_gb,
    }
  })
  return { targets, busy, institutions, scores }
}

const shared = population('shared', 6)
const operational = population('operational', 3)
const pairs = records('paired_intervals')
const intervals = [...new Set(pairs.map(row => row.reference))].map(reference => {
  function interval(metric) {
    const row = pairs.find(r => r.reference === reference && r.metric === metric)
    assert.equal(row.days, pairs[0].days)
    return { delta: row.difference, low: row.lower_95, high: row.upper_95 }
  }
  return { reference, mae: interval('mae_gb'), shortfall: interval('busy_shortfall_gb') }
})
const cpu = JSON.parse(read('hourly_cycle_benchmark/summary.json'))
assert.equal(cpu.institution_hours, operational.targets)
assert.equal(cpu.fallback_count, operational.targets - shared.targets)
const report = {
  shared, operational, intervals, days: pairs[0].days, fallbacks: cpu.fallback_count,
  cpu: { threads: cpu.threads, batches: cpu.hours, median: cpu.median_ms,
    p95: cpu.p95_ms, load: cpu.model_load_and_verify_ms },
}
const output = new URL('../src/features/evaluation/infrastructure/report.json', import.meta.url)
writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
