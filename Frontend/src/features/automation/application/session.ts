import type { Action, Session } from '../domain/session'

const hour = 3_600_000

function prediction(source: Session['source'], row: Session['history'][number]) {
  return source.xgbOnly
    ? {...row, fusionBytes: row.fusionBytes ?? row.predictedBytes, predictedBytes: row.xgbBytes}
    : row
}

export function transition(state: Session | null, event: Action): Session | null {
  // An immutable snapshot doubles as a request token, even across restarts at the same hour.
  if ('session' in event && state !== event.session) return state
  if (event.type === 'start') {
    if (state) return state
    const { source, institution, target, intervalMs, now } = event
    const first = source.series.get(target)
    if (!first || first.institutionId !== institution || !Number.isFinite(intervalMs) || intervalMs < 1000) return null
    const last = source.catalogue.hours.reduce((end, stamp) => Math.max(end, Date.parse(stamp)), target)
    const total = Math.min(event.hours ?? 24, 1 + Math.floor((last - target) / hour))
    return { source, institution, target, intervalMs, total, duration:event.hours, updatedAt: now, history: event.paused ? [] : [prediction(source,first)], retrying: false,
      status: event.paused ? 'paused' : 'running', deadline: now + intervalMs, remainingMs: intervalMs }
  }
  if (!state) return null
  const { status } = state
  if (status === 'cancelled' || status === 'completed') return event.type === 'clear' ? null : state
  // The final forecast still needs its own observation interval.
  if (state.history.length === state.total &&
      ((status === 'running' && event.type === 'due') || (status === 'paused' && event.type === 'step'))) {
    return {...state,status:'completed',updatedAt:event.type === 'step' ? event.now : state.deadline}
  }
  switch (event.type) {
    case 'cancel':
      return { ...state, status: 'cancelled', error: undefined }
    case 'pause':
      return status === 'running'
        ? { ...state, status: 'paused', remainingMs: Math.max(0, state.deadline - event.now) } : state
    case 'step':
    case 'resume':
      if (status !== 'paused') return state
      if (!state.history.length) {
        return { ...state, updatedAt: event.now, history: [prediction(state.source,state.source.series.get(state.target)!)],
          status: event.type === 'step' ? 'paused' : 'running', deadline: event.now + state.intervalMs }
      }
      if (event.type === 'step') return { ...state, status: 'processing', singleStep: true }
      return { ...state, status: 'running', deadline: event.now + state.remainingMs }
    case 'due':
      return status === 'running' ? { ...state, status: 'processing' } : state
    case 'retry':
      return status === 'failed' ? { ...state, status: 'processing', retrying: true, error: undefined } : state
    case 'failure':
      return status === 'processing' ? { ...state, status: 'failed', error: event.error } : state
    case 'result': {
      if (status !== 'processing') return state
      const target = state.target + hour
      const { row } = event
      if (row.institutionId !== state.institution || Date.parse(row.hourStart) !== target ||
          !Number.isFinite(row.predictedBytes) || row.predictedBytes < 0) {
        return { ...state, status: 'failed', error: 'Unexpected forecast. Retry this hour.' }
      }
      const history = [...state.history, prediction(state.source,row)]
      const source = state.source.series.get(target) === row ? state.source :
        { ...state.source, series: new Map(state.source.series).set(target, row) }
      // Keep a short simulated read inside the cadence, but never catch up missed hours in a burst.
      const elapsed = event.now - state.deadline
      const onTime = state.source.saved && !state.singleStep && !state.retrying && elapsed>=0 && elapsed<1000
      const deadline = (onTime ? state.deadline : event.now) + state.intervalMs
      return { ...state, source, history, target, retrying: false, deadline,
        updatedAt: event.now, remainingMs: state.intervalMs, singleStep: false,
        status: state.singleStep ? 'paused' : 'running' }
    }
    default: return state
  }
}
