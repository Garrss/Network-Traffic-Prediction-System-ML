import type { Input } from './input'

export interface Factor {
  source: 'XGBoost' | 'LSTM'
  key: string
  value: number | null
  contributionBytes: number
}

export interface Explanation {
  xgbWeight: number
  lstmWeight: number
  lstmReferenceBytes: number | null
  referenceCorrectionBytes: number
  floorAdjustmentBytes: number
  numericalErrorBytes: number
  changeBytes: number
  factors: Factor[]
}

export function explainsPrediction(e: Explanation, previous: number, forecast: number, model?: string) {
  if (!e || !Array.isArray(e.factors) || ![0, 0.5, 1].includes(e.xgbWeight)
    || e.lstmWeight !== 1 - e.xgbWeight) return false
  const expected = model === 'Fusion 50/50' ? .5 : model === 'LSTM ensemble' ? 0 : 1
  if (model && e.xgbWeight !== expected) return false
  if (![previous, forecast, e.changeBytes, e.referenceCorrectionBytes, e.floorAdjustmentBytes, e.numericalErrorBytes].every(Number.isFinite)
    || (e.lstmReferenceBytes !== null && !Number.isFinite(e.lstmReferenceBytes))
    || e.factors.some(f => !f || typeof f.key !== 'string' || !Number.isFinite(f.contributionBytes)
      || (f.value !== null && !Number.isFinite(f.value)))) return false
  const tree = e.factors.filter(f => f.source === 'XGBoost').length
  const recurrent = e.factors.filter(f => f.source === 'LSTM').length
  if (tree !== (e.xgbWeight ? 25 : 0) || recurrent !== (e.lstmWeight ? 24 : 0)
    || tree + recurrent !== e.factors.length) return false
  const delta = e.factors.reduce((n, f) => n + f.contributionBytes, 0)
    + e.referenceCorrectionBytes + e.floorAdjustmentBytes + e.numericalErrorBytes
  const tolerance = Math.max(1, Math.abs(forecast) * 1e-12)
  return Math.abs(delta - e.changeBytes) <= tolerance && Math.abs(previous + delta - forecast) <= tolerance
}

// File contents stay local. Measure one input change at a time, recomputing derived features.
export function sensitivity(input: Input, forecast: number, run: (sample: Input) => number) {
  const hour = 3600000
  const window = input.rows.filter(r => r[0]! >= input.target - 24 * hour && r[0]! < input.target)
  const mean = Math.round(window.reduce((sum, r) => sum + r[1]!, 0) / window.length)
  const relevant = input.rows.filter(r => r[0] === input.target - 168 * hour || window.includes(r))
  const effects = relevant.map(row => {
    const rows = relevant.map(r => r === row ? [r[0]!, mean, ...r.slice(2)] : r)
    return { lag: (input.target - row[0]!) / hour, change: run({ ...input, rows }) - forecast }
  })
  return { mean, effects: effects.sort((a, b) => Math.abs(b.change) - Math.abs(a.change)) }
}

export function describesMethod(e:Explanation) {
  if(!e.lstmWeight) return 'TreeSHAP covers 25 XGBoost inputs.'
  if(!e.xgbWeight) return 'Integrated Gradients covers 24 hourly values in the LSTM ensemble.'
  return 'Fusion uses 50% XGBoost and 50% LSTM. TreeSHAP covers 25 inputs and Integrated Gradients covers 24 hourly values. Effects already include the model weights.'
}
