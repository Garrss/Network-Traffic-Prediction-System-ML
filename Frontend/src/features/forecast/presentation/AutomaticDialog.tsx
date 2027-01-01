import { ScheduleStatus, type Phase } from '../../automation/presentation/ScheduleStatus'
import { observationSummary, validSchedule, type Detail, type Forecast, type Schedule } from '../../automation/application/schedule'
import { ReplayChart, secondary } from './ReplayResults'
import { LoadingPanel } from '@/app/PageState'
import { StatusBadge, Toast } from '@/app/Feedback'
import { ConfirmDialog, Dialog } from '@/app/Dialog'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import { explainsPrediction, type Explanation } from '@/features/playground/application/explanation'
import { ExplanationPanel } from '@/features/playground/presentation/ExplanationPanel'
import { ScheduleSetup, type SetupProps } from '../../automation/presentation/ScheduleSetup'

const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const gb = (bytes: number) => (bytes / 1e9).toFixed(6) + ' GB'
const button = 'form-control cursor-pointer disabled:opacity-50'

function ExplanationView({ id, row }: { id: number; row: Forecast }) {
  const load = useMemo(() => (signal: AbortSignal) =>
    getJson<Explanation>(`/automatic/${id}/runs/${row.runId}/explanation`, signal), [id, row.runId])
  return <Remote key={id+":"+row.runId} load={load} label="explanation">{explanation =>
    !explanation || !explainsPrediction(explanation,row.predictedBytes-explanation.changeBytes,row.predictedBytes,row.model) ? <p role="alert">Explanation unavailable</p> :
    <ExplanationPanel result={{ explanation, model: row.model, bytes: row.predictedBytes }} value={gb} />
  }</Remote>
}

function Monitor({schedule,back,onBusy}:{schedule:number;back:()=>void;onBusy:(busy:boolean)=>void}) {
  const [job,setJob]=useState<Detail>()
  const [selected,setSelected]=useState<number>()
  const [phase,setPhase]=useState<Phase>('sync')
  const [notice,setNotice]=useState('')
  const clearNotice=useCallback(()=>setNotice(''),[])
  const confirm=useRef<HTMLDialogElement>(null)
  const [confirming,setConfirming]=useState(false)
  const pending=useRef<AbortController|undefined>(undefined)
  const stopped=job?.status==='completed'||job?.status==='cancelled'
  const locked=phase==='processing'||phase==='sync'
  const row=job?.rows.find(r=>r.runId===selected)

  function interrupt(next:Phase) {
    pending.current?.abort()
    pending.current=undefined
    confirm.current?.close()
    onBusy(false)
    clearNotice()
    setPhase(next)
  }
  async function refresh(action?:string,poll=false) {
    if(action && (!job || phase!=='live' || stopped)) return
    if(!navigator.onLine) return interrupt('offline')
    if(pending.current) {
      if(poll || locked) return
      pending.current.abort()
    }
    const controller=new AbortController()
    pending.current=controller
    const timeout=window.setTimeout(()=>controller.abort(),15000)
    if(!poll) setPhase(action?'processing':'sync')
    if(action) onBusy(true)
    try {
      const path='/automatic/'+schedule+(action?'/control':'')
      const response=await fetch((import.meta.env.VITE_API_BASE_URL??'/api/v1')+path,{
        signal:controller.signal,method:action?'POST':'GET',cache:'no-store',
        headers:{'Content-Type':'application/json'},
        body:action?JSON.stringify({action,revision:job?.revision}):undefined,
      })
      if(pending.current!==controller) return
      if(response.status===409) return interrupt('conflict')
      if(!response.ok) throw Error('Schedule unavailable')
      const data:Detail=await response.json()
      if(pending.current!==controller) return
      if(!validSchedule(data,schedule)) throw Error('Invalid schedule')
      if(job && (job.id_institution!==data.id_institution || job.start!==data.start || job.revision>data.revision || job.elapsedHours>data.elapsedHours ||
        job.rows.some(r=>!data.rows.some(item=>item.runId===r.runId && item.hourStart===r.hourStart)))) return interrupt('conflict')
      const latest=data.rows.sort((a,b)=>Date.parse(a.hourStart)-Date.parse(b.hourStart)).at(-1)
      if(job && data.status==='completed' && job.status!=='completed') {
        setNotice('Schedule complete · '+data.rows.length+' forecasts · '+data.skipped.length+' skipped')
      } else if(job && data.status==='failed' && job.status!=='failed') {
        clearNotice()
      } else if(job && latest && latest.runId!==job.rows.at(-1)?.runId) {
        setNotice('Forecast ready · '+stamp(latest.hourStart)+' UTC · '+gb(latest.predictedBytes))
      } else if(job && !poll) setNotice('Schedule updated')
      setJob(data)
      setPhase('live')
    } catch(err) {
      if(pending.current===controller) interrupt(err instanceof TypeError || controller.signal.aborted?'offline':'unavailable')
    } finally {
      window.clearTimeout(timeout)
      if(pending.current===controller) {
        pending.current=undefined
        onBusy(false)
      }
    }
  }
  useEffect(()=>{
    void refresh()
    return ()=>{pending.current?.abort();pending.current=undefined}
  },[schedule])
  useEffect(()=>{
    if(stopped) return
    function offline(){if(phase!=='away') interrupt('offline')}
    function online(){if(phase==='offline' && !document.hidden) void refresh()}
    function visibility(){
      if(phase==='away') return
      if(document.hidden) interrupt('sync')
      else void refresh()
    }
    window.addEventListener('offline',offline)
    window.addEventListener('online',online)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      window.removeEventListener('offline',offline)
      window.removeEventListener('online',online)
      document.removeEventListener('visibilitychange',visibility)
    }
  })
  useEffect(()=>{
    if(!job || phase!=='live' || confirming || document.hidden ||
      !['running','processing','waiting','waiting_for_data'].includes(job.status)) return
    const due=job.nextRunAt?Date.parse(job.nextRunAt)-Date.now():Infinity
    const interval=job.status==='processing'?1500:Math.min(30,job.interval_seconds)*1000
    const timer=window.setTimeout(()=>void refresh(undefined,true),Math.min(interval,Math.max(1500,due)))
    return ()=>window.clearTimeout(timer)
  },[job,phase,confirming])
  const sync=<button className="button-primary" onClick={()=>void refresh()}>{phase==='conflict'?'Refresh':phase==='offline'?'Reconnect':phase==='away'?'Return to schedule':'Retry'}</button>
  if(!job) return locked?<LoadingPanel label="Loading schedule…"/>:<div className="panel mt-5">
    <h2 role="alert">{phase==='offline'?'Connection lost':'Schedule unavailable'}</h2>
    {sync} <button className={secondary} onClick={back}>All schedules</button></div>
  const {observations,missing}=observationSummary(job)
  return <div className="grid grid-cols-1 gap-4">
    <Toast failed={job.status==='failed'} message={notice} onDismiss={clearNotice}/>
    <ConfirmDialog dialog={confirm} title={'Cancel schedule #'+schedule+'?'} keep="Keep schedule"
      description="This stops future runs permanently. Saved predictions will remain available."
      onClose={()=>setConfirming(false)} onConfirm={()=>void refresh('cancel')}/>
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
        <button className={secondary} onClick={()=>{pending.current?.abort();pending.current=undefined;setConfirming(true);confirm.current?.showModal()}}>Cancel schedule</button>
      </>}
      {phase!=='away' && <button className={secondary} disabled={locked} onClick={back}>All schedules</button>}
      {phase==='live' && <button className={secondary} onClick={()=>void refresh()}>Refresh</button>}
    </div>
    <p className={phase==='away'?'text-caption text-support mt-14':'text-caption text-support'}>Server schedule　/　All times UTC</p>
    {phase==='live' && <>
      {!!job.skipped.length && <details><summary className="cursor-pointer">{job.skipped.length} hours skipped</summary>
        {job.skipped.map(r => <p key={r.hourStart}>{stamp(r.hourStart)} UTC · {r.reason === 'missing_weekly' ? 'Missing weekly lag' : 'Missing previous hour'}</p>)}</details>}
      <ReplayChart history={job.rows} total={job.hours} start={Date.parse(job.start)} paused={job.status==='paused'}
        inspect={i=>setSelected(job.rows[i]!.runId)} />
      {!!job.rows.length && <div className="max-h-64 min-w-0 overflow-auto" tabIndex={0} role="region" aria-label="Schedule results">
        <table className="w-full text-right text-caption tabular-nums max-md:block md:whitespace-nowrap">
          <thead className="sticky top-0 bg-panel max-md:sr-only"><tr>
            {['Hour UTC','Model','History','Forecast','Reserved','Explanation'].map(h => <th key={h} className="px-2 py-2 first:text-left">{h}</th>)}
          </tr></thead>
          <tbody className="max-md:grid">{job.rows.toReversed().map(r => <tr key={r.runId} className="border-t border-main/10 max-md:grid max-md:gap-1 max-md:py-2 max-md:text-left">
            <td className="md:px-2 text-left">{stamp(r.hourStart)}<span className="md:hidden"> UTC</span></td>
            <td className="md:px-2">{r.model}</td>
            <td className="md:px-2"><span className="md:hidden text-support">History · </span>{r.observedHours24}/24h</td>
            <td className="md:px-2"><span className="md:hidden text-support">Forecast · </span>{gb(r.predictedBytes)}</td>
            <td className="md:px-2"><span className="md:hidden text-support">Reserved · </span>{r.reservedMbps.toFixed(4)} Mbps</td>
            <td><button aria-expanded={selected === r.runId} className="min-h-touch cursor-pointer text-highlight" onClick={() => setSelected(selected === r.runId ? undefined : r.runId)}>
              {selected === r.runId ? 'Hide' : 'Explain'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>}
      {row && <div><p>{stamp(row.hourStart)} UTC · {row.model}</p><ExplanationView id={job.id} row={row} /></div>}
    </>}
  </div>
}


function SavedSchedules({setSelected}: {setSelected:(id:number)=>void}) {
  const [pages, setPages] = useState<number[]>([])
  const before = pages.at(-1)
  const load = useMemo(() => (signal: AbortSignal) =>
    getJson<Schedule[]>('/automatic?limit=11' + (before ? '&before=' + before : ''), signal), [before])
  return <>
    <h3 className="mb-2 mt-5 text-subtitle">Saved schedules</h3>
    <Remote load={load} label="schedules">{data => <>
      {!data.length && <p className="text-support">No schedules saved yet.</p>}
      {data.slice(0,10).map(s => <button key={s.id} onClick={()=>setSelected(s.id)}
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
          {typeof view==='number'?<button className={secondary+' ml-auto'} disabled={busy} onClick={()=>setView('list')}>Demo index</button>:<span className="ml-auto text-caption font-bold text-highlight">Historical replay</span>}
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
