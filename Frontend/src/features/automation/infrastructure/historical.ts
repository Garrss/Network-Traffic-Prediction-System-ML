import { forecastsFor, savedForecasts } from '../../forecast/infrastructure/replayRepository'
import type { ReplayReader } from '../domain/session'

export const historical: ReplayReader = {
  async read(source, id, target, reload, signal) {
    if(source.csv) {
      const {csvForecast}=await import('../../playground/application/csvForecast')
      signal.throwIfAborted()
      return csvForecast(source.csv.input,target,source.csv.choice)
    }
    let row = source.series.get(target)
    if (reload) {
      const load = source.saved ? savedForecasts(id) : forecastsFor(id)
      const rows = await load(signal)
      row = rows.find(item => Date.parse(item.hourStart) === target)
    }
    if (!row) throw Error('No historical forecast for ' + new Date(target).toISOString().slice(0,16).replace('T',' ') +
      ' UTC. Retry when data is available or cancel to choose another time.')
    return row
  },
}
