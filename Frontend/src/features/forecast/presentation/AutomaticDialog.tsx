import { ReplayChart } from './ReplayResults'
import { LoadingPanel, RecoveryPanel } from '@/app/PageState'
import { Countdown, StatusBadge, HourProgress, Toast } from '@/app/Feedback'
import { ConfirmDialog, Dialog } from '@/app/Dialog'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import type { Explanation } from '@/features/playground/application/explanation'
import { ExplanationPanel } from '@/features/playground/presentation/ExplanationPanel'
import { ScheduleSetup, type SetupProps } from '../../automation/presentation/ScheduleSetup'

interface Schedule {
  id: number
  id_institution: number
  revision: number
  status: string
  start: string
  interval_seconds: number
  hours: number
  elapsedHours: number
  policy: string
  limit: number
  nextTarget: string | null
  nextRunAt: string | null
  error: string | null
}
interface Forecast {
  runId: number
  model: 'Fusion 50/50' | 'XGBoost' | 'XGBoost Fallback'
  hourStart: string
  predictedBytes: number
  reservedMbps: number
  observedHours24: number
}
interface Detail extends Schedule {
  rows: Forecast[]
  skipped: { hourStart: string; reason: string }[]
}


const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const gb = (bytes: number) => (bytes / 1e9).toFixed(6) + ' GB'
const button = 'form-control cursor-pointer disabled:opacity-50'

function ExplanationView({ id, row }: { id: number; row: Forecast }) {
  const load = useMemo(() => (signal: AbortSignal) =>
    getJson<Explanation>(`/automatic/${id}/runs/${row.runId}/explanation`, signal), [id, row.runId])
  return <Remote load={load} label="explanation">{explanation =>
    <ExplanationPanel result={{ explanation, model: row.model, bytes: row.predictedBytes }} value={gb} />
  }</Remote>
}

function Monitor({ schedule, back }: { schedule: number; back: () => void }) {
  const [job, setJob] = useState<Detail>()
  const [selected, setSelected] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const clearNotice = useCallback(() => setNotice(''), [])
  const confirm = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  const request = useRef<AbortController | null>(null)

  async function refresh(action?: string) {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(!!action)
    setError('')
    try {
      const path = '/automatic/' + schedule + (action ? '/control' : '')
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + path, {
        signal: controller.signal, method: action ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: action ? JSON.stringify({action, revision: job?.revision}) : undefined,
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Schedule unavailable')
      if (controller.signal.aborted) return
      const latest = (data as Detail).rows.at(-1)
      if (job && data.status==='completed' && job.status!=='completed') {
        setNotice('Schedule complete · '+data.rows.length+' forecasts · '+data.skipped.length+' skipped')
      } else if (job && data.status==='failed' && job.status!=='failed') {
        setNotice('Forecast failed · '+(data.error || 'Check the schedule'))
      } else if (job && latest && latest.runId !== job.rows.at(-1)?.runId) {
        setNotice('Forecast ready · ' + stamp(latest.hourStart) + ' UTC · ' + gb(latest.predictedBytes))
      } else if (action && job?.status !== data.status) {
        setNotice('Schedule #' + schedule + ' · ' + data.status)
      } else if (error) {
        setNotice('Schedule updated')
      }
      setJob(data)
    } catch (err) {
      if (!controller.signal.aborted) {
        clearNotice()
        setError(err instanceof Error ? err.message : 'Unable to load schedule')
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
    return () => request.current?.abort()
  }, [schedule])
  useEffect(() => {
    if (!job || !['running','processing'].includes(job.status) || busy || error || confirming) return
    const due = job.nextRunAt ? Date.parse(job.nextRunAt)-Date.now() : Infinity
    const interval = job.status==='processing' ? 1500 : Math.min(30,job.interval_seconds)*1000
    const delay = Number.isFinite(due) ? Math.min(interval,Math.max(1500,due)) : interval
    const timer = window.setTimeout(() => void refresh(), delay)
    return () => window.clearTimeout(timer)
  }, [job, busy, error, confirming])
  const row = job?.rows.find(r => r.runId === selected)
  const stopped = job?.status === 'completed' || job?.status === 'cancelled'
  return <div className="mt-3 grid grid-cols-1 gap-3">
    <Toast failed={job?.status==='failed'} message={notice} onDismiss={clearNotice} />
    <ConfirmDialog dialog={confirm} title={`Cancel schedule #${schedule}?`} keep="Keep schedule"
      description="This stops future runs permanently. Saved predictions will remain available."
      onClose={() => setConfirming(false)} onConfirm={() => void refresh('cancel')} />
    <div className="flex flex-wrap gap-2">
      <button className={button} disabled={busy} onClick={back}>All schedules</button>
      <button className={button} disabled={busy} onClick={() => void refresh()}>Refresh</button>
      {job && !stopped && !error && job.status!=='processing' && <>
        {job.status === 'running'
          ? <button className="button-primary" disabled={busy} onClick={() => void refresh('pause')}>Pause</button>
          : <>
            <button className="button-primary" disabled={busy} onClick={() => void refresh('resume')}>Resume</button>
            <button className={button} disabled={busy} onClick={() => void refresh('run_now')}>{job.status==='failed'?'Retry':'Run one hour'}</button>
          </>}
        <button className={button} disabled={busy} onClick={() => {
          setConfirming(true)
          confirm.current?.showModal()
        }}>Cancel schedule</button>
      </>}
    </div>
    {error && <RecoveryPanel title="Schedule unavailable" retry={() => void refresh()}>
      {error}{job && ' Showing the last saved update.'}
    </RecoveryPanel>}
    {!job && !error && <LoadingPanel label="Loading schedule…" />}
    {job && <>
      <section className="grid min-w-0 gap-3 rounded-card border border-divider bg-page p-inset">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-subtitle">#{job.id} · Institution {job.id_institution}</h3>
          <StatusBadge status={error ? 'Last known: ' + job.status : busy ? 'processing' : job.status} />
        </div>
        <HourProgress label="Processed hours" value={job.elapsedHours} total={job.hours} />
        <p className="text-caption">{job.status==='completed'?'Schedule complete · ':''}Forecasts {job.rows.length}　/　Skipped {job.skipped.length}</p>
        {job.status==='processing' && <p role="status">Checking for a new forecast…</p>}
        {job.nextRunAt && job.status === 'running' && !error && !busy && <Countdown deadline={job.nextRunAt} />}
      </section>
      <p className="text-caption text-support">Start {stamp(job.start)} UTC · {job.interval_seconds}s interval · {job.limit * 100}% limit · {job.policy}</p>
      {job.nextTarget && <p>Next CESNET hour · {stamp(job.nextTarget)} UTC</p>}
      {job.nextRunAt && !stopped && <p className="text-caption text-support">Next scheduled run · {new Date(job.nextRunAt).toLocaleString()} local time</p>}
      {job.error && <p role="alert">{job.error}</p>}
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
      <div className="mx-auto max-w-[80rem] px-4 pb-6 md:px-9 lg:px-16">
        <div className="flex min-h-20 flex-wrap items-center gap-x-2 md:gap-x-4 border-b border-divider py-3">
          <button type="button" disabled={busy} aria-label="Close" title="Back to Traffic Forecast"
            className="flex min-h-touch cursor-pointer items-center gap-2 rounded-control text-left"
            onClick={()=>dialog.current?.close()}>
            <span className="grid size-9 place-items-center rounded-nav bg-action text-metric text-inverse">C</span>
            <span className="text-control">CESNET<span className="block text-brand tracking-brand text-support">TRAFFIC LAB</span></span>
            <span className="ml-10 text-body text-support max-md:hidden">Traffic Forecast　/　{view==='setup'?'New schedule':'Schedules'}</span>
          </button>
          <span className="ml-auto text-caption font-bold text-highlight">Historical replay</span>
          {!props.saved && <button type="button" disabled={busy} className="min-h-touch cursor-pointer text-caption text-support hover:text-main"
            onClick={()=>setView(view==='setup'?'list':'setup')}>{view==='setup'?'Saved schedules':'New schedule'}</button>}
          <button type="button" aria-label="Back to dashboard" disabled={busy} onClick={()=>dialog.current?.close()}
            className="min-h-touch min-w-8 cursor-pointer px-1 text-xl text-support hover:text-main">×</button>
        </div>
        {open && (view==='setup' ? <ScheduleSetup {...props} onBusy={setBusy} monitor={setView}/>
          : view==='list' ? <SavedSchedules setSelected={setView}/>
          : <Monitor schedule={view} back={()=>setView('list')}/>)}
      </div>
    </Dialog>
  </>
}
