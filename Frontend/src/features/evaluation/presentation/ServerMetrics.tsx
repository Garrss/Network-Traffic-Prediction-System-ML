import type { Detail, ModelScore } from '../../automation/application/schedule'
import { serverComparison } from '../../forecast/application/comparison'
import { mb, stamp } from '../../forecast/presentation/ReplayResults'

const percent=(n?:number|null)=>n==null?'N/A':(100*n).toFixed(2)+'%'
const volume=(n?:number)=>n===undefined?'N/A':mb(n)

function Scores({title,rows}:{title:string;rows:ModelScore[]}) {
  return <div role="region" aria-label={title} tabIndex={0} className="overflow-x-auto">
    <table className="w-full text-right whitespace-nowrap text-caption">
      <caption className="text-left text-control font-bold pb-2">{title}</caption>
      <thead><tr>{['Model','Hours','MAE (MB)','RMSE (MB)','WAPE','Bias (MB)'].map(label=>
        <th key={label} className="p-2 first:text-left text-support">{label}</th>)}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.model} className="border-t border-divider">
        <th className="p-2 text-left" scope="row">{r.model}</th>
        <td>{r.evaluatedHours}</td><td>{mb(r.maeBytes)}</td><td>{mb(r.rmseBytes)}</td>
        <td>{percent(r.wape)}</td><td>{r.biasBytes>0?'+':''}{mb(r.biasBytes)}</td>
      </tr>)}</tbody>
    </table>
  </div>
}

export function ServerMetrics({job,live}:{job:Detail;live:boolean}) {
  const {evaluation:e,rows}=job
  const {count,mae,rmse,wape,consistent}=serverComparison(job)
  const statuses=['pending','missing','unavailable','cancelled']
  const last=rows.at(-1)
  const valid=e && consistent && e.deployed.reduce((total,r)=>total+r.evaluatedHours,0)===count &&
    e.sharedHours+e.legacyHours<=count && e.shared.length===(e.sharedHours?4:0) &&
    e.shared.every(r=>r.evaluatedHours===e.sharedHours)
  return <section aria-label="Server session evaluation" className="panel grid min-w-0 gap-4 tabular-nums border border-highlight/30">
    <div className="flex flex-wrap justify-between gap-2">
      <h2 className="text-subtitle">Server session evaluation</h2>
      <span className="text-support">Schedule #{job.id} / Institution {job.id_institution} / {job.status}</span>
    </div>
    {!live && <p role="status">Last synchronized scores. Open the server schedule to check its status.</p>}
    <p className="text-caption text-support">{stamp(Date.parse(job.start))} UTC
      {last && ' to '+stamp(Date.parse(last.hourStart))+' UTC'} / {job.skipped.length} skipped
      {statuses.map(status=>' / '+rows.filter(r=>r.observationStatus===status).length+' '+status)}</p>
    {!valid?<p role="alert">Session scores unavailable. Refresh the server schedule.</p>:<>
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-live="polite">
        {Object.entries({'Evaluated hours':count+' / '+rows.length,'MAE (MB)':volume(mae),
          'RMSE (MB)':volume(rmse),WAPE:percent(wape)}).map(([name,value])=>
          <div key={name}><dt className="text-caption text-support">{name}</dt>
            <dd className="text-subtitle text-highlight wrap-anywhere">{value}</dd></div>)}
      </dl>
      {count===0?<p>No released forecast and observation pairs yet.</p>:<>
        <Scores title="Models used by the schedule" rows={e.deployed}/>
        <p className="text-caption text-support">Each model is scored on the hours it served. Fallback predictions are listed separately.</p>
        {e.sharedHours>0?<Scores title="Comparison on shared hours" rows={e.shared}/>:
          <p>No released hours with all model outputs available.</p>}
        <p className="text-caption text-support">Shared hours require complete model outputs and an observation.
          The previous hour is a persistence baseline. {e.legacyHours} evaluated hours predate model output storage.</p>
      </>}
      <details className="text-caption text-support">
        <summary className="cursor-pointer">How to read session scores</summary>
        <p>MAE averages absolute errors. RMSE gives larger errors more weight. Positive bias means forecasts were high on average.
          WAPE is absolute error divided by total actual traffic. It is undefined for zero total traffic.
          All errors use forecasts before bandwidth margins. The research report uses a separate test population.</p>
      </details>
    </>}
  </section>
}
