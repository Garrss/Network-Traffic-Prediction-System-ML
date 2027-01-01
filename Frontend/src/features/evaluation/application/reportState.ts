import type { Evaluation, Population, Interval } from '../domain/evaluation'

function complete(data: Population, size: number) {
  return data?.targets > 0 && data.institutions > 0 && Number.isFinite(data.busy)
    && Array.isArray(data.scores) && data.scores.length === size
    && data.scores.every(row => row && typeof row.model === 'string'
      && [row.mae,row.rmse,row.bias,row.busyBias,row.wape,row.shortfall].every(Number.isFinite)
      && row.mae >= 0 && row.shortfall >= 0)
    && new Set(data.scores.map(row => row.model)).size === size
    && data.scores.some(row => row.model === 'previous_hour' && row.mae > 0)
}

function validInterval(value: Interval) {
  return value && [value.delta,value.low,value.high].every(Number.isFinite) && value.low <= value.high
}

export function reportState(report: Evaluation | null) {
  if (!report || !Object.keys(report).length ||
    (report.shared?.scores?.length === 0 && report.operational?.scores?.length === 0)) return 'empty'
  const { shared, operational, intervals, cpu, fallbacks, days } = report
  if (!complete(shared,6) || !complete(operational,3) || !Array.isArray(intervals) || intervals.length !== 2
    || !intervals.every(pair => pair && typeof pair.reference === 'string' && validInterval(pair.mae) && validInterval(pair.shortfall))
    || !cpu || ![cpu.median,cpu.p95,cpu.load,cpu.batches,cpu.threads,fallbacks,days].every(Number.isFinite)) return 'incomplete'
  return 'ready'
}
