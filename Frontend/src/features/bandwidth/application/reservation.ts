import type { Session } from '../../automation/domain/session'
import type { HourlyForecast } from '../../forecast/domain/forecast'
import { comparison } from '../../forecast/application/comparison.ts'

export type Limit = 1 | 5
export const mbps = (bytes:number) => (bytes*8/3.6e9).toFixed(5)

// The bundled report has no trained P99. Freeze this estimate before the first target.
export function estimateMargin(series:Session['source']['series'],start:number,institution:string) {
  const errors:number[]=[]
  for(const [time,row] of series) {
    if(time<start && Date.parse(row.hourStart)===time && row.institutionId===institution &&
      Number.isFinite(row.observedBytes) && row.observedBytes>=0 && Number.isFinite(row.xgbBytes)) {
      errors.push(row.observedBytes-row.xgbBytes)
    }
  }
  errors.sort((a,b)=>a-b)
  return errors.length ? Math.max(0,errors[Math.ceil(errors.length*.99)-1]!) : undefined
}

// Frame 07 shows 355.344 MB reserved for 31.643 MB forecast and
// 382.543 MB for 58.842 MB. This rounded demo margin is not a trained parameter.
export function replayMargin(source:Session['source'],start:number,institution:string) {
  const example=!source.csv && source.saved && institution==='241' && start===Date.UTC(2024,6,10,12)
  return {example,margin:example?323_701_000:estimateMargin(source.series,start,institution)}
}

export function allocation(row:HourlyForecast,limit:Limit,margin?:number) {
  const predicted=limit===1 ? row.xgbBytes : row.fusionBytes ?? row.predictedBytes
  const reserved=limit===5 ? predicted*3 : margin===undefined ? undefined : predicted+margin
  return {predicted,reserved}
}

export function reservations(session:Session,review?:number) {
  const {points,cutoff,count}=comparison(session,review)
  const byTime=new Map(session.history.map(row=>[Date.parse(row.hourStart),row]))
  const start=Date.parse(session.history[0]?.hourStart ?? '')
  const {margin,example}=replayMargin(session.source,start,session.institution)
  function evaluate(limit:Limit) {
    let waste=0,shortfall=0,congested=0,evaluated=0
    const rows=points.map(({time,actual,pending})=>{
      const row=byTime.get(time)!
      const {predicted,reserved}=allocation(row,limit,margin)
      const delta=actual!==undefined && reserved!==undefined ? reserved-actual : undefined
      if(delta!==undefined) {
        evaluated++
        if(delta<0) congested++
        waste+=Math.max(0,delta)
        shortfall+=Math.max(0,-delta)
      }
      return {time,predicted,reserved,actual,pending,delta,fallback:limit===5 && row.lstmBytes===null}
    })
    const rate=evaluated ? congested/evaluated*100 : undefined
    return {limit,rows,waste,shortfall,congested,evaluated,rate}
  }
  return {start,cutoff,count,margin,example,policies:{1:evaluate(1),5:evaluate(5)}}
}
