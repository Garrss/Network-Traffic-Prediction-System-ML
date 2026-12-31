import type { HourlyForecast } from '../domain/forecast'

export const HOUR = 3_600_000
export type Unit = 'GB' | 'Mbps'
export const timeZone = 'Europe/Prague'
const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' })
const calendar = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric' })
export const time = (ms: number) => clock.format(ms)
export const date = (ms: number) => calendar.format(ms)
export const interval = (ms: number) => time(ms) + '–' + time(ms + HOUR) + ' CEST'

export function convert(bytes: number, unit: Unit) {
  return unit === 'GB' ? bytes / 1e9 : bytes * 8 / 3600 / 1e6
}

export function amount(bytes: number, unit: Unit) {
  const n = convert(bytes, unit)
  if (n !== 0 && Math.abs(n) < .0001) return n < 0 ? '>−0.0001' : '<0.0001'
  return n.toFixed(4)
}

export function indexForecasts(rows: readonly HourlyForecast[]) {
  const institutions = new Map<string, Map<number, HourlyForecast>>()
  const days = new Map<string, Set<number>>()
  for (const row of rows) {
    const ms = Date.parse(row.hourStart)
    const day = date(ms)
    if (!days.has(day)) days.set(day, new Set())
    days.get(day)!.add(ms)
    if (!institutions.has(row.institutionId)) institutions.set(row.institutionId, new Map())
    institutions.get(row.institutionId)!.set(ms, row)
  }
  return { institutions, days }
}

// Preserve missing hours and mask the unrevealed observation before rendering.
export function replayWindow(series: ReadonlyMap<number, HourlyForecast>, target: number, revealed = false) {
  return Array.from({ length: 9 }, (_, i) => {
    const ms = target - (8 - i) * HOUR
    const row = series.get(ms)
    return {
      ms,
      observed: ms < target || revealed ? row?.observedBytes : undefined,
      predicted: row?.predictedBytes,
      previous: row?.previousBytes,
      fallback: row?.lstmBytes === null,
    }
  })
}

export type Point = ReturnType<typeof replayWindow>[number]
