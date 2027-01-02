import { useState } from 'react'
import type { Detail, Forecast } from '../../automation/application/schedule'
import { mb, panel, stamp } from '../../forecast/presentation/ReplayResults'

const volume=(n?:number|null)=>n==null?'Unavailable':mb(n)+' MB'
const status=(r:Forecast)=>r.observationStatus==='available'
  ? r.capacityUse?.congested?'Congested':'Covered' : r.observationStatus??'unconfirmed'
const time=(r:Forecast)=>stamp(Date.parse(r.hourStart))

export function ServerBandwidth({job}:{job:Detail}) {
  const [review,setReview]=useState<number>()
  const {rows,bandwidth:b}=job
  const row=rows.find(r=>r.runId===review)??rows.at(-1)
  if(!row) return <p role="status">Waiting for the first capacity recommendation.</p>
  if(!b || !row.allocation || rows.some(r=>!r.allocation ||
    (r.observationStatus==='available')!==!!r.capacityUse) ||
    b.evaluatedHours!==rows.filter(r=>r.capacityUse).length)
    return <p role="alert">Bandwidth details unavailable. Refresh the schedule.</p>
  const basis=row.allocation
  const actual=row.observationStatus==='available'?row.observedBytes:undefined
  const peak=Math.max(1,row.reservedBytes,actual??0,row.predictedBytes)
  const bars=[['Forecast',row.predictedBytes,'bg-highlight'],['Reserved',row.reservedBytes,'bg-prediction'],
    ['Actual',actual,'bg-main']] as const
  return <section aria-label="Dynamic bandwidth" className="grid min-w-0 gap-4 tabular-nums">
    <div className="flex flex-wrap justify-between gap-3">
      <h2 className="text-subtitle">Dynamic bandwidth</h2>
      <span>Institution {job.id_institution} / {job.policy} / {job.limit*100}% congestion target</span>
    </div>
    <div className="grid gap-4 md:grid-cols-2">
      <section className={panel+' p-4 grid gap-2'}>
        <label className="grid gap-2">Review allocation
          <select className="form-control w-full min-w-0" value={review??''}
            onChange={e=>setReview(e.target.value?Number(e.target.value):undefined)}>
            <option value="">Follow latest</option>
            {rows.toReversed().map(r=><option key={r.runId} value={r.runId}>{time(r)} UTC</option>)}
          </select>
        </label>
        <p>{time(row)} UTC / {row.model}</p>
        <strong className="text-subtitle text-highlight">{row.reservedMbps.toFixed(5)} Mbps</strong>
        <p>{volume(basis.baseBytes)} base + {volume(basis.marginBytes)} margin</p>
        <p className="text-caption text-support">{basis.fallback?'XGBoost fallback':basis.source}
          {b.marginMethod==='residual_quantile'?' / Residual P'+b.marginParameter*100:' / '+b.marginParameter*100+'% margin'}
          {basis.previousBusy?' / Previous hour busy':''}</p>
      </section>
      <section className={panel+' p-4 grid gap-3'}>
        <h3 className="font-bold capitalize">{status(row)}</h3>
        {bars.map(([label,n,color])=><div key={label}>
          <div className="flex justify-between"><span>{label}</span><strong>{n==null?status(row):volume(n)}</strong></div>
          {n!=null && <div className="mt-1 h-2 rounded-full bg-main/15">
            <div className={'h-full rounded-full '+color} style={{width:n/peak*100+'%'}}/>
          </div>}
        </div>)}
      </section>
    </div>
    <p aria-live="polite">Reserved across {rows.length} forecasts / {volume(b.reservedBytes)}.
      {' '}{b.evaluatedHours} evaluated, {b.congestedHours} congested, {job.skipped.length} skipped.</p>
    <dl className="grid gap-3 sm:grid-cols-3">
      {Object.entries({'Congestion':b.congestion==null?'Awaiting actuals':(100*b.congestion).toFixed(2)+'%',
        'Unused':volume(b.wasteBytes),'Shortfall':volume(b.shortfallBytes)}).map(([label,n])=>
        <div key={label} className={panel+' p-3'}><dt>{label}</dt><dd className="text-subtitle">{n}</dd></div>)}
    </dl>
    <p className="text-caption text-support">Only released hours count toward congestion, unused capacity and shortfall. Mbps is the hourly average. Recommendations do not change router settings.</p>
    <div role="region" aria-label="Hourly allocations" className="overflow-auto max-h-64" tabIndex={0}>
      <table className="w-full whitespace-nowrap text-right text-caption">
        <thead className="sticky top-0 bg-panel"><tr>
          {['Hour UTC','Reserved Mbps','Reserved MB','Actual MB','Unused MB','Shortfall MB','Status'].map(h=>
            <th key={h} className="p-2 first:text-left">{h}</th>)}
        </tr></thead>
        <tbody>{rows.toReversed().map(r=><tr key={r.runId} className="border-t border-divider">
          <th scope="row" className="p-2 text-left">{time(r)}</th>
          <td>{r.reservedMbps.toFixed(5)}</td><td>{mb(r.reservedBytes)}</td>
          <td>{r.capacityUse && r.observedBytes!=null?mb(r.observedBytes):'-'}</td>
          <td>{r.capacityUse?mb(r.capacityUse.wasteBytes):'-'}</td>
          <td>{r.capacityUse?mb(r.capacityUse.shortfallBytes):'-'}</td>
          <td className="p-2 capitalize">{status(r)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}
