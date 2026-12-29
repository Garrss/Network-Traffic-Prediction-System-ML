interface Observation {
  hourStart: string
  predictedBytes: number
  observedBytes: number
  reservedBytes: number
}

export function timeline(start: string, hours: number, rows: Observation[]) {
  const origin = Date.parse(start)
  const byTime = new Map(rows.map(r => [Date.parse(r.hourStart), r]))
  const peak = Math.max(1, ...rows.flatMap(r => [r.observedBytes, r.reservedBytes, r.predictedBytes]))
  return {
    peak,
    slots: Array.from({length:hours}, (_,index) => byTime.get(origin + index * 3600000)),
  }
}
