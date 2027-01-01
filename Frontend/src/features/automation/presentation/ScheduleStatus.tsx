import type { ReactNode } from 'react'
import { Countdown } from '@/app/Feedback'
import { clock, panel, stamp } from '../../forecast/presentation/ReplayResults'

export type Snapshot = {
  institution:string
  csv?:boolean
  id?:number
  status:string
  total:number
  elapsed:number
  forecasts:number
  skipped:number
  observations?:number
  missing:number
  target?:number
  interval:number
  policy:string
  deadline?:string
  error?:string
}
export type Phase = 'live'|'away'|'sync'|'offline'|'conflict'|'processing'|'unavailable'

function statusCopy(s:Snapshot,phase:Phase) {
  const local=s.id===undefined
  const target=s.target===undefined?'':clock(s.target)+' '
  if(phase==='away') return ['Away','Schedule view closed',local
    ? 'This replay continues in this tab. Return to see its latest progress. Keep the tab open.'
    : 'The server still has the schedule. Return to fetch its latest progress without starting another job.']
  if(phase==='sync') return ['Updating','Synchronizing schedule','Checking the latest progress before enabling controls.']
  if(phase==='offline') return ['Offline','Connection lost','Showing the last known progress. Reconnect to check the schedule before making changes.']
  if(phase==='conflict') return ['Out of date','Schedule changed','Another update reached the server. Refresh to review it before trying again.']
  if(phase==='unavailable') return ['Unavailable','Schedule unavailable','Showing the last saved update. Retry to check the schedule.']
  if(phase==='processing' || s.status==='processing') return ['Processing','Checking for a new forecast…','Previous results remain available while this update is processed.']
  if(s.status==='failed') return ['Failed',target+'forecast failed',(s.error?s.error+' ':'')+'Retry just this hour and stay paused, or resume automatic runs at '+(target?target+'UTC.':'the failed hour.')]
  if(s.status==='cancelled') return ['Cancelled','Schedule cancelled','Future runs have stopped. Previous results are still available.']
  if(s.status==='completed') return ['Completed','Schedule complete','All scheduled hours have been processed. Review the results below.']
  if(s.status==='paused' || s.status==='pending') return ['Paused','Automatic runs paused','Resume the schedule or run one hour and stay paused.']
  if(['waiting','waiting_for_data'].includes(s.status)) return ['Waiting','Waiting for data',s.csv?'Add the next hourly observation from your CSV.':local?'Retry when historical data becomes available.':'The schedule is waiting for the next observation. Progress will update automatically.']
  return ['Running','Automatic prediction is running',local?'New forecasts appear automatically while this tab stays open.':'You can leave this view. The server continues processing scheduled hours.']
}

export function ScheduleStatus({snapshot:s,phase,children}:{snapshot:Snapshot;phase:Phase;children:ReactNode}) {
  const [label,title,description]=statusCopy(s,phase)
  const stale=['away','sync','offline','conflict','unavailable'].includes(phase)
  const active=phase==='live' && s.status==='running'
  return <div className="grid gap-4 text-caption tabular-nums wrap-anywhere">
    <div className="mt-4">
      <h2 className="text-display tracking-tight md:text-[2.25rem] max-sm:text-[1.625rem]">Prediction schedule</h2>
      <p className="text-support mt-2">Institution {s.institution}　/　{s.id===undefined?'Local demo':'#'+s.id}　/　{s.csv?'Local CSV Replay':'Historical replay'}</p>
    </div>
    <section className="rounded-card border border-highlight/20 bg-selected p-5 flex flex-col min-h-62">
      <div role={['Failed','Offline','Out of date','Unavailable'].includes(label!)?'alert':'status'} aria-atomic="true">
        <div className="flex justify-between gap-2"><strong className="uppercase text-highlight">{label}</strong><span className="text-support">{s.id===undefined?'In-tab replay':'Server schedule'}</span></div>
        <h3 className="text-metric my-3 md:text-[1.75rem] max-sm:text-[1.375rem]">{title}</h3>
        <p className="text-base">{description}</p>
        {s.error && label!=='Failed' && phase==='live' && <p className="mt-2 text-highlight">{s.error}</p>}
      </div>
      <div className="mt-auto pt-5 flex flex-wrap gap-2 max-sm:[&>button]:grow [&>button]:px-6">{children}</div>
    </section>
    <div className="grid gap-4 md:grid-cols-[1.16fr_1fr]">
      <section className={panel+' p-4 min-w-0 min-h-52'}>
        <div className="flex justify-between gap-2 text-control"><strong>{stale?'Last known progress':'Replay progress'}</strong><strong className="text-highlight">{s.elapsed} / {s.total} h</strong></div>
        <progress className="sr-only" aria-label="Processed hours" value={s.elapsed} max={s.total}/>
        <div aria-hidden="true" className="flex gap-0.5 sm:gap-1 my-5">{Array.from({length:s.total},(_,i)=>
          <span key={i} className={'h-4 flex-1 rounded-xs '+(i<s.elapsed?'bg-prediction':'bg-main/15')}/>)}</div>
        <dl className="grid grid-cols-2 text-support">
          <div><dt>Forecasts generated</dt><dd className="text-metric text-main text-[1.75rem]">{s.forecasts}</dd></div>
          <div><dt>Skipped</dt><dd className="text-metric text-main">{s.skipped}</dd></div>
        </dl>
        <p className="text-highlight mt-5">Observations received　{s.observations===undefined?'Unconfirmed':s.observations+' / '+s.total}</p>
        {s.missing>0 && <p className="mt-2">{s.missing} missing observations · Excluded from evaluation</p>}
      </section>
      <section className={panel+' p-4 min-w-0'}>
        <h3 className="text-control font-bold">Schedule details</h3>
        <dl className="grid gap-3 mt-4">
          <div className="flex justify-between gap-2"><dt className="text-support">Policy</dt><dd>{s.policy}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-support">Interval</dt><dd>{s.interval}s per replay hour</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-support">{stale?'Last known target':'Next target'}</dt><dd>{s.target===undefined?'—':stamp(s.target)+' UTC'}</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt className="text-support">Next run</dt><dd>{stale?'Unconfirmed':active && s.deadline?<Countdown deadline={s.deadline}/>:active?'Waiting for data':'Off'}</dd></div>
        </dl>
      </section>
    </div>
  </div>
}
