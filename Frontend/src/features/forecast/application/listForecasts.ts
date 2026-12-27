import type { HourlyForecast } from '../domain/forecast'

export interface ForecastRepository {
  list(): Promise<readonly HourlyForecast[]>
}

export function createListForecasts(repository: ForecastRepository) {
  return async () => {
    const forecasts = await repository.list()
    return forecasts.toSorted((a, b) => Date.parse(a.hourStart) - Date.parse(b.hourStart))
  }
}
