import { getJson } from '@/app/Remote'
import { createListForecasts } from '../application/listForecasts'
import type { HourlyForecast } from '../domain/forecast'

export interface Catalogue {
  institutions: number[]
  hours: string[]
}

export async function loadCatalogue(signal: AbortSignal) {
  const data = await getJson<Catalogue>('/forecasts/institutions', signal)
  if (!data.institutions.length || !data.institutions.every(Number.isSafeInteger)
    || !data.hours.length || !data.hours.every(t => Number.isFinite(Date.parse(t)))) {
    throw new Error('Invalid forecast catalogue')
  }
  return data
}

export function forecastsFor(id: string) {
  return (signal: AbortSignal) => createListForecasts({
    async list() {
      const rows = await getJson<HourlyForecast[]>('/forecasts?id_institution=' + encodeURIComponent(id), signal)
      if (!Array.isArray(rows) || !rows.every(row => row.institutionId === id
        && Number.isFinite(Date.parse(row.hourStart))
        && [row.predictedBytes, row.previousBytes, row.observedBytes, row.xgbBytes]
          .every(value => Number.isFinite(value) && value >= 0)
        && [row.lstmBytes, row.gruBytes, row.fusionBytes].every(value =>
          row.fallback ? value === null : typeof value === 'number' && Number.isFinite(value) && value >= 0)
        && row.predictedBytes === (row.fallback ? row.xgbBytes : row.fusionBytes))) {
        throw new Error('Invalid replay')
      }
      return rows
    },
  })()
}

export async function savedCatalogue() {
  const { default: rows } = await import('./replay.json')
  return {
    institutions: [...new Set(rows.map(row => Number(row.institutionId)))],
    hours: [...new Set(rows.map(row => row.hourStart))].sort(),
  }
}

export function savedForecasts(id: string) {
  return async (): Promise<HourlyForecast[]> => {
    const { default: rows } = await import('./replay.json')
    return rows.filter(row => row.institutionId === id)
  }
}
