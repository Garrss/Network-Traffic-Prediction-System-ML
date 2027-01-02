import { ServerMetrics } from './ServerMetrics'
import { useSession } from '../../automation/presentation/SessionProvider'
import { sessionModel,sessionSource } from '../../automation/application/context'
import { comparison } from '../../forecast/application/comparison'
import { mb,stamp,secondary } from '../../forecast/presentation/ReplayResults'

export function SessionMetrics(){
  const {server,session}=useSession()
  return <>
    {server.ref && (server.job
      ? <ServerMetrics job={server.job} live={server.phase==='live'}/>
      : <p role="status">Server evaluation / {server.phase}</p>)}
    {session && <ReplayMetrics/>}
  </>
}

function ReplayMetrics(){
  const {session}=useSession()
  if(!session) return null
  const {points,count,mae,rmse,wape}=comparison(session)
  const missing=points.filter(p=>!p.pending && p.actual===undefined).length
  const models=new Set(session.history.map(r=>sessionModel(session,r)))
  return <section data-session-metrics aria-label="Replay evaluation" className="panel border border-highlight/30 grid gap-3 tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-subtitle">Replay evaluation</h2>
        <p className="mt-1 text-support text-caption">{sessionSource(session)} · Institution {session.institution} · {Array.from(models).join(' + ')||sessionModel(session)}</p>
      </div>
      {!!points.length && <a href="#traffic-forecast?chart" className={secondary}>Prediction vs Actual</a>}
    </div>
    <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-live="polite">
      {Object.entries({'Evaluated hours':count+' / '+points.length,'MAE · MB':mae===undefined?'—':mb(mae),'RMSE · MB':rmse===undefined?'—':mb(rmse),
        'WAPE':wape===undefined?'—':(wape*100).toFixed(2)+'%'}).map(([name,value])=>
        <div key={name}><dt className="text-caption text-support">{name}</dt><dd className="text-subtitle text-highlight wrap-anywhere">{value}</dd></div>)}
    </dl>
    <p className="text-caption text-support">{points.length?stamp(points[0]!.time)+' – '+stamp(session.target)+' UTC · ':''}{missing} missing · {points.filter(p=>p.pending).length} pending</p>
    <details className="text-caption text-support"><summary className="cursor-pointer">How these metrics are calculated</summary>
      Only closed hours with observations are evaluated. MAE averages absolute errors. RMSE is the square root of the mean squared error. WAPE divides the sum of absolute errors by total observed traffic and is undefined when demand is zero. One MB is 1,000,000 bytes.
    </details>
    <p className="text-caption">The research report covers a separate test population.</p>
  </section>
}
