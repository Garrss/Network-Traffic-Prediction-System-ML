import { useMemo } from 'react'
import { getJson, Remote } from '@/app/Remote'
import type { Detail, Forecast } from '../../automation/application/schedule'
import { explainsPrediction, type Explanation } from '../../playground/application/explanation'
import { ExplanationPanel } from '../../playground/presentation/ExplanationPanel'
import { mb, stamp } from './ReplayResults'

type RunExplanation = Explanation & {
  scheduleId:number
  sessionKey:string
  id_institution:number
  runId:number
  hourStart:string
  model:string
  previousBytes:number
  predictedBytes:number
}

const value=(bytes:number)=>mb(bytes)+' MB'

export function ServerExplanation({job,row}:{job:Detail;row:Forecast}) {
  const {id,sessionKey,id_institution}=job
  const {runId,hourStart,model,previousBytes,predictedBytes}=row
  // A poll can replace the snapshot while the selected run remains unchanged.
  const load=useMemo(()=>async(signal:AbortSignal)=>{
    const data=await getJson<RunExplanation>(`/automatic/${id}/runs/${runId}/explanation`,signal)
    if(data.scheduleId!==id || data.sessionKey!==sessionKey || data.id_institution!==id_institution ||
      data.runId!==runId || Date.parse(data.hourStart)!==Date.parse(hourStart) ||
      data.model!==model || data.predictedBytes!==predictedBytes || previousBytes===undefined ||
      data.previousBytes!==previousBytes || !explainsPrediction(data,previousBytes,predictedBytes,model))
      throw Error('Explanation does not match the selected forecast')
    return data
  },[id,sessionKey,id_institution,runId,hourStart,model,previousBytes,predictedBytes])
  return <section aria-label="Saved explanation" className="min-w-0">
    <p>{stamp(Date.parse(hourStart))} UTC / {model} / Run #{runId}</p>
    <Remote load={load} label="explanation">{explanation =>
      <ExplanationPanel result={{explanation,model,bytes:predictedBytes}} value={value}/>
    }</Remote>
  </section>
}
