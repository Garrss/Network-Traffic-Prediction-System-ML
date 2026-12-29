export interface HourlyForecast {
  readonly institutionId: string
  readonly hourStart: string
  readonly predictedBytes: number
  readonly observedBytes: number
  readonly previousBytes: number
  readonly xgbBytes: number
  readonly lstmBytes: number | null
  readonly gruBytes?: number | null
  readonly fusionBytes?: number | null
  readonly fallback?: boolean
}
