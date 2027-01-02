import type { Session } from '../../automation/domain/session'
import type { Detail } from '../../automation/application/schedule'

const hour = 3_600_000

function metrics(points: {error:number|undefined;actual:number|undefined}[]) {
  let count=0, absolute=0, squared=0, demand=0
  for(const {actual,error} of points) {
    if(actual===undefined || error===undefined) continue
    count++
    demand+=actual
    absolute+=Math.abs(error)
    squared+=error**2
  }
  return {count,wape:demand?absolute/demand:undefined,mae:count?absolute/count:undefined,
    rmse:count?Math.sqrt(squared/count):undefined}
}

export function serverComparison(job:Detail) {
  // A completed schedule may still be waiting for its final observation.
  const points=job.rows.map(row=>{
    const actual=row.observationStatus==='available' && row.observedBytes!=null
      ? row.observedBytes : undefined
    const error=actual===undefined ? undefined : row.predictedBytes-actual
    return {time:Date.parse(row.hourStart),runId:row.runId,predicted:row.predictedBytes,
      actual,error,pending:row.observationStatus==='pending',status:row.observationStatus,model:row.model}
  }).sort((a,b)=>a.time-b.time)
  const calculated=metrics(points)
  const reported=job.comparison
  const equal=(a:number|undefined,b:number|null)=>a===undefined ? b===null :
    b!==null && Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a))
  const consistent=(!reported || (reported.evaluatedHours===calculated.count &&
    equal(calculated.mae,reported.maeBytes) && equal(calculated.rmse,reported.rmseBytes) &&
    equal(calculated.wape,reported.wape))) && job.rows.every(row=>{
      if(row.observationStatus!=='available' || row.observedBytes==null)
        return row.errorBytes==null && row.absoluteErrorBytes==null
      const error=row.predictedBytes-row.observedBytes
      return !reported || (equal(error,row.errorBytes??null) && equal(Math.abs(error),row.absoluteErrorBytes??null))
    })
  return {points,...calculated,consistent}
}

export function comparison(session: Session, review?: number) {
  const {history,target,status,institution} = session
  const closed = !session.source.csv && (status === 'completed' || status === 'processing' || status === 'failed')
  const cutoff = Math.min(target + (closed ? hour : 0), review ?? Infinity)
  const points = history.flatMap(row => {
    const time = Date.parse(row.hourStart)
    if (row.institutionId !== institution || !Number.isFinite(time) || time > cutoff) return []
    const pending = time + hour > cutoff
    const actual = !pending && Number.isFinite(row.observedBytes) && row.observedBytes >= 0
      ? row.observedBytes : undefined
    const error = actual === undefined ? undefined : row.predictedBytes - actual
    return [{time,predicted:row.predictedBytes,actual,error,pending}]
  })
  return {points,cutoff,...metrics(points)}
}
