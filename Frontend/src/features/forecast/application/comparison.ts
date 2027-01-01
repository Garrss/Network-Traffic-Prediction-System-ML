import type { Session } from '../../automation/domain/session'

const hour = 3_600_000

export function comparison(session: Session, review?: number) {
  const {history,target,status,institution} = session
  const closed = !session.source.csv && (status === 'completed' || status === 'processing' || status === 'failed')
  const cutoff = Math.min(target + (closed ? hour : 0), review ?? Infinity)
  let count = 0, absolute = 0, squared = 0, demand = 0
  const points = history.flatMap(row => {
    const time = Date.parse(row.hourStart)
    if (row.institutionId !== institution || !Number.isFinite(time) || time > cutoff) return []
    const pending = time + hour > cutoff
    const actual = !pending && Number.isFinite(row.observedBytes) && row.observedBytes >= 0
      ? row.observedBytes : undefined
    const error = actual === undefined ? undefined : row.predictedBytes - actual
    if (error !== undefined) {
      demand += actual!
      count++
      absolute += Math.abs(error)
      squared += error ** 2
    }
    return [{time,predicted:row.predictedBytes,actual,error,pending}]
  })
  return {points,count,cutoff,wape:demand ? absolute/demand : undefined,mae:count ? absolute/count : undefined,rmse:count ? Math.sqrt(squared/count) : undefined}
}
