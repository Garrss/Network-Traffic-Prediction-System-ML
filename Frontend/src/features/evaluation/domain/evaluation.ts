export interface Score {
  model: string
  mae: number
  rmse: number
  wape: number
  bias: number
  busyBias: number
  shortfall: number
}

export interface Population {
  targets: number
  busy: number
  institutions: number
  scores: Score[]
}

export interface Interval {
  delta: number
  low: number
  high: number
}

export interface Evaluation {
  shared: Population
  operational: Population
  intervals: { reference: string; mae: Interval; shortfall: Interval }[]
  days: number
  fallbacks: number
  cpu: { threads: number; batches: number; median: number; p95: number; load: number }
}
