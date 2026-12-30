import type { Policy } from '../domain/scenario'

const names: Record<string, string> = {
  fusion: 'Fusion', fusion_floor: 'Fusion Floor', hybrid: 'Hybrid', xgboost: 'XGBoost',
  lstm: 'LSTM', persistence: 'Persistence', static: 'Static',
}
export const name = (policy: string, full = false) =>
  full && policy === 'persistence' ? 'Previous hour (Persistence)' : names[policy] ?? policy
export const gb = (n: number) => Math.round(n).toLocaleString('en-US')
export const rate = (n: number) => (n * 100).toFixed(3) + '%'
export const status = (n: number, limit: number) => n <= limit ? 'Within limit' : 'Exceeded'
export function windowCongestion(actual: number, limit: number) {
  const comparison = actual > limit ? 'above' : actual < limit ? 'below' : 'equal to'
  return 'Selected hours: ' + rate(actual) + ' · ' + comparison + ' the ' + (limit * 100)
    + '% overall target. The target applies across all institution-hours in the test population.'
}
export const setting = (row: Policy) => row.margin === 'multiplier'
  ? (1 + row.parameter) + ' × forecast'
  : row.margin === 'train_quantile' ? 'Training P' + row.parameter * 100
  : 'Forecast + P' + row.parameter * 100 + ' residual margin'
