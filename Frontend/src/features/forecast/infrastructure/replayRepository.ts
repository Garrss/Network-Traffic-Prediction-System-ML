import type { ForecastRepository } from '../application/listForecasts'
import type { HourlyForecast } from '../domain/forecast'
import replayUrl from './replay.json?url'

function isForecast(row: HourlyForecast) {
  return typeof row?.institutionId === 'string' && Number.isFinite(Date.parse(row.hourStart))
    && [row.predictedBytes, row.previousBytes, row.observedBytes, row.xgbBytes, row.lstmBytes ?? 0]
      .every(value => Number.isFinite(value) && value >= 0)
    && row.lstmBytes !== undefined
}

export const replayRepository: ForecastRepository = {
  async list() {
    const response = await fetch(replayUrl)
    if (!response.ok) throw new Error('Replay unavailable')
    const rows = await response.json()
    if (!Array.isArray(rows) || !rows.every(isForecast)) throw new Error('Invalid replay')
    return rows
  },
}
