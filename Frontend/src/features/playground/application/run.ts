import type { Explanation } from './explanation'
import type { Model } from './input'
import type { predict } from './predict'

export type Prediction = ReturnType<typeof predict> & {
  explanation?: Explanation
  sensitivity?: { mean: number; effects: { lag: number; change: number }[] }
}
export type Run =
  | { status: 'ready' | 'running' | 'cancelled'; choice: Model }
  | { status: 'failed'; choice: Model; message: string }
  | { status: 'complete'; choice: Model; result: Prediction }

type Event =
  | { type: 'choose'; choice: Model }
  | { type: 'start' | 'cancel' }
  | { type: 'success'; result: Prediction }
  | { type: 'failure'; message: string }

export function transition(state: Run, event: Event): Run {
  const { choice, status } = state
  switch (event.type) {
    case 'choose': return status === 'running' ? state : { status: 'ready', choice: event.choice }
    case 'start': return { status: 'running', choice }
    case 'cancel': return status === 'running' ? { status: 'cancelled', choice } : state
    case 'failure': return status === 'running' ? { status: 'failed', choice, message: event.message } : state
    case 'success':
      if (status !== 'running') return state
      if (![event.result.bytes, event.result.xgb, event.result.lstm ?? 0].every(Number.isFinite)) {
        return { status: 'failed', choice, message: 'The model returned an invalid value. Check your input.' }
      }
      return { status: 'complete', choice, result: event.result }
  }
}
