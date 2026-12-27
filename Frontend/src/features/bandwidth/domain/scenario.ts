export type Population = 'shared' | 'operational'
export type Mode = 0.01 | 0.05 | 'matched'
export interface Policy {
  policy: string
  rate: number
  busyRate: number
  reserved: number
  waste: number
  shortfall: number
  busyShortfall: number
  margin: string
  parameter: number
  gamma: number
}
export interface Scenario {
  population: string
  limit: number
  winner: string
  calibration: number
  validation: number
  targets: number
  busyTargets: number
  rows: Policy[]
}
export interface Report {
  scenarios: Scenario[]
  matched: { limit: number; policy: string; waste: number }[]
}
