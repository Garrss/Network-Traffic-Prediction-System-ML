import type { Input,Model } from '../../playground/application/input'
import type { HourlyForecast } from '../../forecast/domain/forecast'

export interface ReplaySource {
  readonly csv?:{input:Input;choice:Model}
  readonly xgbOnly?: boolean
  readonly saved: boolean
  readonly catalogue: { institutions: number[]; hours: string[] }
  readonly series: ReadonlyMap<number, HourlyForecast>
}

// A read is scoped to one institution and one UTC target. No server job is created.
export interface ReplayReader {
  read(source: ReplaySource, institution: string, target: number, reload: boolean,
    signal: AbortSignal): Promise<HourlyForecast>
}

export interface Session {
  source: ReplaySource
  institution: string
  status: 'waiting' | 'running' | 'paused' | 'processing' | 'failed' | 'completed' | 'cancelled'
  intervalMs: number
  deadline: number
  remainingMs: number
  target: number
  duration?: 1 | 24 | 48 | 72
  total: number
  history: readonly HourlyForecast[]
  updatedAt: number
  singleStep?: boolean
  retrying: boolean
  error?: string
}

export type Action =
  | { type:'extend';session:Session;input:Input;now:number }
  | { type: 'start'; hours?: 1 | 24 | 48 | 72; paused?: boolean; source: ReplaySource; target: number; institution: string; intervalMs: number; now: number }
  | { type: 'pause' | 'resume' | 'step'; now: number }
  | { type: 'cancel' | 'clear' }
  | { type: 'retry'; once?:boolean }
  | { type: 'due'; session: Session }
  | { type: 'result'; session: Session; row: HourlyForecast; now: number }
  | { type: 'failure'; session: Session; error: string }

