import { ServerBandwidth } from '../../bandwidth/presentation/ServerBandwidth'
import { useSession } from '../../automation/presentation/SessionProvider'
import { ScheduleStatus } from '../../automation/presentation/ScheduleStatus'
import { observationSummary, type Schedule } from '../../automation/application/schedule'
import { ReplayChart, secondary } from './ReplayResults'
import { ServerComparison } from './PredictionActual'
import { LoadingPanel } from '@/app/PageState'
import { StatusBadge, Toast } from '@/app/Feedback'
import { ConfirmDialog, Dialog } from '@/app/Dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import { ServerExplanation } from './ServerExplanation'
import { ScheduleSetup, type SetupProps } from '../../automation/presentation/ScheduleSetup'

const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const gb = (bytes: number) => (bytes / 1e9).toFixed(6) + ' GB'
const button = 'form-control cursor-pointer disabled:opacity-50'

function Monitor({schedule,back,onBusy,compare=false}:{schedule:number;back?:()=>void;onBusy:(busy:boolean)=>void;compare?:boolean}) {
  const [view,setView]=useState(compare?'compare':'results')
  const {server}=useSession()
  const {job,phase,notice,clearNotice,stopped,interrupt,refresh,setConfirming}=server
  const [selected,setSelected]=useState<number|'latest'>()
  const confirm=useRef<HTMLDialogElement>(null)
  const locked=phase==='processing'||phase==='sync'
  const row=selected==='latest'?job?.rows.at(-1):job?.rows.find(r=>r.runId===selected)
  useEffect(()=>{onBusy(phase==='processing')},[phase,onBusy])
  useEffect(()=>()=>setConfirming(false),[setConfirming])
  useEffect(()=>{if(phase!=='live') confirm.current?.close()},[phase])
  if(!server.ref) return <p role="alert">Schedule unavailable. Select another saved schedule.</p>
  const sync=<button className="button-primary" onClick={()=>void refresh()}>{phase==='conflict'?'Refresh':phase==='offline'?'Reconnect':phase==='away'?'Return to schedule':'Retry'}</button>
  if(!job) return locked?<LoadingPanel label="Loading schedule…"/>:<div className="panel mt-5">
    <h2 role="alert">{phase==='offline'?'Connection lost':'Schedule unavailable'}</h2>
    <p role="status">{server.recoveryMessage || notice}</p>
    {sync} {back && <button className={secondary} onClick={back}>All schedules</button>}</div>
  const {observations,missing}=observationSummary(job)
  return <div className="grid grid-cols-1 gap-4">
    <Toast failed={job.status==='failed'} message={notice} onDismiss={clearNotice}/>
    <ConfirmDialog dialog={confirm} title={'Cancel schedule #'+schedule+'?'} keep="Keep schedule"
      description="This stops future runs permanently. Saved predictions will remain available."
      onClose={()=>setConfirming(false)} onConfirm={()=>void refresh('cancel')}/>
    {server.recoveryMessage && <p role="status">{server.recoveryMessage}</p>}
    <ScheduleStatus phase={phase} snapshot={{
      institution:String(job.id_institution),id:job.id,status:job.status,total:job.hours,elapsed:job.elapsedHours,
      forecasts:job.rows.length,skipped:job.skipped.length,observations,missing,interval:job.interval_seconds,
      policy:job.policy+' · '+job.limit*100+'%',deadline:job.nextRunAt??undefined,
      target:!stopped && job.nextTarget?Date.parse(job.nextTarget):undefined,error:job.error??undefined
    }}>
      {!locked && phase!=='live' && sync}
      {phase==='live' && !stopped && job.status!=='processing' && <>
        {job.status==='running'?<button className="button-primary" onClick={()=>void refresh('pause')}>Pause</button>:
          ['paused','failed','pending'].includes(job.status) && <>
            <button className="button-primary" onClick={()=>void refresh('run_now')}>{job.status==='failed'?'Retry once':'Run one hour'}</button>
            <button className={secondary} onClick={()=>void refresh('resume')}>Resume</button>
          </>}
        {job.status!=='failed' && <button className={secondary} onClick={()=>interrupt('away')}>Leave schedule</button>}
      </>}
    </ScheduleStatus>
    <div className="flex flex-wrap gap-2">
      {phase==='live' && !stopped && job.status!=='processing' && <>
        {job.status==='failed' && <button className={secondary} onClick={()=>interrupt('away')}>Leave schedule</button>}
        <button className={secondary} onClick={()=>{setConfirming(true);confirm.current?.showModal()}}>Cancel schedule</button>
      </>}
      {back && phase!=='away' && <button className={secondary} disabled={locked} onClick={back}>All schedules</button>}
      {phase==='live' && <button className={secondary} onClick={()=>void refresh()}>Refresh</button>}
      {phase==='live' && <>
        {view!=='results' && <button className={secondary} onClick={()=>setView('results')}>Schedule results</button>}
        {view!=='compare' && <button className={secondary} onClick={()=>setView('compare')}>Prediction vs Actual</button>}
        {view!=='bandwidth' && <button className={secondary} onClick={()=>setView('bandwidth')}>Dynamic bandwidth</button>}
      </>}
    </div>
    <p className={phase==='away'?'text-caption text-support mt-14':'text-caption text-support'}>Server schedule　/　All times UTC</p>
    {/* Preserve the selected XAI hour through manual steps and refreshes. */}
    <div className={phase==='live'?'contents':'hidden'}>
      {job.nextObservationAt && <p className="text-support">Final observation pending until {new Date(job.nextObservationAt).toISOString().slice(0,19).replace('T',' ')} UTC</p>}
      {!!job.skipped.length && <details><summary className="cursor-pointer">{job.skipped.length} hours skipped</summary>
        {job.skipped.map(r => <p key={r.hourStart}>{stamp(r.hourStart)} UTC · {r.reason === 'missing_weekly' ? 'Missing weekly lag' : 'Missing previous hour'}</p>)}</details>}
      {view==='bandwidth'?<ServerBandwidth job={job}/>:view==='compare'?<ServerComparison job={job}/>:<>
      {!!job.rows.length && <button className={secondary} aria-pressed={selected==='latest'}
        onClick={()=>setSelected(selected==='latest'?undefined:'latest')}>
        {selected==='latest'?'Stop following explanations':'Explain latest forecast'}
      </button>}
      {row && <ServerExplanation job={job} row={row}/>}
      <ReplayChart history={job.rows} total={job.hours} start={Date.parse(job.start)} paused={job.status==='paused'}
        inspect={i=>setSelected(job.rows[i]!.runId)} />
      {!!job.rows.length && <div className="max-h-64 min-w-0 overflow-auto" tabIndex={0} role="region" aria-label="Schedule results">
        <table className="w-full text-right text-caption tabular-nums max-md:block md:whitespace-nowrap">
          <thead className="sticky top-0 bg-panel max-md:sr-only"><tr>
            {['Hour UTC','Model','History','Forecast','Actual','Reserved','Explanation'].map(h => <th key={h} className="px-2 py-2 first:text-left">{h}</th>)}
          </tr></thead>
          <tbody className="max-md:grid">{job.rows.toReversed().map(r => <tr key={r.runId} className="border-t border-main/10 max-md:grid max-md:gap-1 max-md:py-2 max-md:text-left">
            <td className="md:px-2 text-left">{stamp(r.hourStart)}<span className="md:hidden"> UTC</span></td>
            <td className="md:px-2">{r.model}</td>
            <td className="md:px-2"><span className="md:hidden text-support">History · </span>{r.observedHours24}/24h</td>
            <td className="md:px-2"><span className="md:hidden text-support">Forecast · </span>{gb(r.predictedBytes)}</td>
            <td className="md:px-2"><span className="md:hidden text-support">Actual · </span>{r.observedBytes!=null?gb(r.observedBytes):r.observationStatus??'Unconfirmed'}</td>
            <td className="md:px-2"><span className="md:hidden text-support">Reserved · </span>{r.reservedMbps.toFixed(4)} Mbps</td>
            <td><button aria-expanded={selected === r.runId} className="min-h-touch cursor-pointer text-highlight" onClick={() => setSelected(selected === r.runId ? undefined : r.runId)}>
              {selected === r.runId ? 'Hide' : 'Explain'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      </>}
    </div>
  </div>
}


export function ServerSessionBar() {
  const {server}=useSession()
  const {ref,job,phase}=server
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  const [compare,setCompare]=useState(false)
  const [busy,setBusy]=useState(false)
  if(!ref) return server.notice ? <p role="alert">{server.notice}
    <button className={secondary} onClick={server.clearNotice}>Dismiss</button></p> : null
  const latest=job?.rows.at(-1)
  return <section aria-label="Active server schedule" className="panel mb-4 flex flex-wrap items-center gap-3 text-caption">
    <div className="grow">
      <strong className="text-highlight">Server schedule #{ref.id}</strong>
      {job && <> · Institution {job.id_institution} · {job.elapsedHours}/{job.hours} h · {job.rows.length} forecasts · {observationSummary(job).observations ?? '—'} observed</>}
      <p role="status" className="text-support">
        {phase==='live' ? job?.status : phase==='sync' ? 'Synchronizing' : phase==='processing' ? 'Updating' :
          (job?'Last known progress · ':'')+phase}
        {server.recoveryMessage && ' / '+server.recoveryMessage}
        {latest && <> · {stamp(latest.hourStart)} UTC · Forecast {gb(latest.predictedBytes)} · Reserved {latest.reservedMbps.toFixed(4)} Mbps</>}
      </p>
    </div>
    <button className="button-secondary" onClick={()=>{setCompare(false);setOpen(true);dialog.current?.showModal()}}>View server schedule</button>
    {latest && phase==='live' && <button className={secondary} onClick={()=>{setCompare(true);setOpen(true);dialog.current?.showModal()}}>Prediction vs Actual</button>}
    <button className={secondary} disabled={phase==='processing'} title="Stop following this schedule in this tab without cancelling it"
      onClick={()=>server.select(null)}>Stop following</button>
    <Dialog ref={dialog} aria-label="Server schedule" className="panel m-auto max-h-[92dvh] w-[min(95%,75rem)] overflow-auto"
      onCancel={e=>{if(busy)e.preventDefault()}} onClose={()=>setOpen(false)}>
      <div className="flex items-center justify-between"><h2 className="text-subtitle">Server schedule #{ref.id}</h2>
        <button className={secondary} disabled={busy} onClick={()=>dialog.current?.close()}>Close</button></div>
      {open && <Monitor schedule={ref.id} onBusy={setBusy} compare={compare}/>}
    </Dialog>
  </section>
}

function SavedSchedules({setSelected}: {setSelected:(id:number)=>void}) {
  const {follow}=useSession()
  const [pages, setPages] = useState<number[]>([])
  const before = pages.at(-1)
  const load = useMemo(() => (signal: AbortSignal) =>
    getJson<Schedule[]>('/automatic?limit=11' + (before ? '&before=' + before : ''), signal), [before])
  return <>
    <h3 className="mb-2 mt-5 text-subtitle">Saved schedules</h3>
    <Remote load={load} label="schedules">{data => <>
      {!data.length && <p className="text-support">No schedules saved yet.</p>}
      {data.slice(0,10).map(s => <button key={s.id} onClick={()=>{follow(s);setSelected(s.id)}}
        className="flex w-full cursor-pointer flex-wrap justify-between gap-2 border-t border-main/10 py-3 text-left hover:text-highlight">
        <strong>#{s.id} · Institution {s.id_institution}</strong><span>{stamp(s.start)} UTC</span><span>{s.elapsedHours}/{s.hours}h <StatusBadge status={s.status} /></span>
      </button>)}
      {!!pages.length && <button className={button} onClick={()=>setPages(pages.slice(0,-1))}>Newer</button>}
      {data.length>10 && <button className={button} onClick={()=>setPages([...pages,data[9]!.id])}>Older</button>}
    </>}</Remote>
  </>
}

export function AutomaticDialog({autoOpen,onOpened,...props}: SetupProps & {autoOpen?: boolean; onOpened?: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!autoOpen) return
    setOpen(true)
    dialog.current?.showModal()
    onOpened?.()
  }, [autoOpen,onOpened])
  const [view, setView] = useState<'setup'|'list'|number>('setup')
  return <>
    <button className="button-primary" aria-haspopup="dialog" onClick={()=>{
      setView('setup')
      setOpen(true)
      dialog.current?.showModal()
    }}>Automatic prediction</button>
    <Dialog ref={dialog} onClose={()=>setOpen(false)} onCancel={e=>{if(busy)e.preventDefault()}}
      aria-label="Automatic prediction" className="m-0 h-dvh max-h-none! w-full max-w-none bg-page">
      <div className="mx-auto max-w-[80rem] px-4 pb-6 md:px-9 lg:px-14">
        <div className="flex min-h-20 flex-wrap items-center gap-x-2 md:gap-x-4 border-b border-divider py-3">
          <button type="button" disabled={busy} aria-label="Close" title="Back to Traffic Forecast"
            className="flex min-h-touch cursor-pointer items-center gap-2 rounded-control text-left"
            onClick={()=>dialog.current?.close()}>
            <span className="grid size-9 place-items-center rounded-nav bg-action text-metric text-inverse">C</span>
            <span className="text-control">CESNET<span className="block text-brand tracking-brand text-support">TRAFFIC LAB</span></span>
            <span className="ml-10 text-body text-support max-md:hidden">Traffic Forecast　/　{view==='setup'?'New schedule':view==='list'?'Schedules':'Automatic prediction'}</span>
          </button>
          {typeof view==='number'?<button className={secondary+' ml-auto'} disabled={busy} onClick={()=>setView('list')}>All schedules</button>:<span className="ml-auto text-caption font-bold text-highlight">Historical replay</span>}
          {!props.saved && typeof view!=='number' && <button type="button" disabled={busy} className="min-h-touch cursor-pointer text-caption text-support hover:text-main"
            onClick={()=>setView(view==='setup'?'list':'setup')}>{view==='setup'?'Saved schedules':'New schedule'}</button>}
          {typeof view!=='number' && <button type="button" aria-label="Back to dashboard" disabled={busy} onClick={()=>dialog.current?.close()}
            className="min-h-touch min-w-8 cursor-pointer px-1 text-xl text-support hover:text-main">×</button>}
        </div>
        {open && (view==='setup' ? <ScheduleSetup {...props} onBusy={setBusy} monitor={setView}/>
          : view==='list' ? <SavedSchedules setSelected={setView}/>
          : <Monitor key={view} onBusy={setBusy} schedule={view} back={()=>setView('list')}/>)}
      </div>
    </Dialog>
  </>
}
