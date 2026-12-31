import { Dialog } from '@/app/Dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import type { Explanation } from '@/features/playground/application/explanation'
import { ExplanationPanel } from '@/features/playground/presentation/ExplanationPanel'
import { HOUR } from '../application/replay'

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
interface Props { id: string; target: number; last: number }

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
      if (!controller.signal.aborted) setJob(data)
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Unable to load schedule')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
    return () => request.current?.abort()
  }, [schedule])
  useEffect(() => {
    if (job?.status !== 'running' || busy || error) return
    const timer = window.setTimeout(() => void refresh(), Math.min(30, job.interval_seconds) * 1000)
    return () => window.clearTimeout(timer)
  }, [job, busy, error])
  const row = job?.rows.find(r => r.runId === selected)
  const stopped = job?.status === 'completed' || job?.status === 'cancelled'
  return <div className="mt-3 grid gap-3">
    <div className="flex flex-wrap gap-2">
      <button className={button} disabled={busy} onClick={back}>All schedules</button>
      <button className={button} disabled={busy} onClick={() => void refresh()}>Refresh</button>
      {job && !stopped && !error && <>
        {job.status === 'running'
          ? <button className="button-primary" disabled={busy} onClick={() => void refresh('pause')}>Pause</button>
          : <>
            <button className="button-primary" disabled={busy} onClick={() => void refresh('resume')}>Resume</button>
            <button className={button} disabled={busy} onClick={() => void refresh('run_now')}>Run one hour</button>
          </>}
        <button className={button} disabled={busy} onClick={() => {
          if (window.confirm('Cancel this schedule permanently? Saved predictions will remain available.')) void refresh('cancel')
        }}>Cancel schedule</button>
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!job && !error && <p role="status">Loading schedule…</p>}
    {job && <>
      <h3 className="text-subtitle">#{job.id} · Institution {job.id_institution} · {job.status} · {job.elapsedHours}/{job.hours}h</h3>
      <progress className="w-full text-highlight accent-current" aria-label="Processed hours" max={job.hours} value={job.elapsedHours} />
      <p className="text-caption text-support">Start {stamp(job.start)} UTC · {job.interval_seconds}s interval · {job.limit * 100}% limit · {job.policy}</p>
      {job.nextTarget && <p>Next CESNET hour · {stamp(job.nextTarget)} UTC</p>}
      {job.nextRunAt && <p className="text-caption text-support">Next scheduled run · {new Date(job.nextRunAt).toLocaleString()} local time</p>}
      {job.error && <p role="alert">{job.error}</p>}
      {!!job.skipped.length && <details><summary className="cursor-pointer">{job.skipped.length} hours skipped</summary>
        {job.skipped.map(r => <p key={r.hourStart}>{stamp(r.hourStart)} UTC · {r.reason === 'missing_weekly' ? 'Missing weekly lag' : 'Missing previous hour'}</p>)}</details>}
      <div className="max-h-64 overflow-auto">
        <table className="w-full whitespace-nowrap text-right text-caption tabular-nums">
          <thead className="sticky top-0 bg-panel"><tr>
            {['Hour UTC','Model','History','Forecast','Reserved','Explanation'].map(h => <th key={h} className="px-2 py-2 first:text-left">{h}</th>)}
          </tr></thead>
          <tbody>{job.rows.toReversed().map(r => <tr key={r.runId} className="border-t border-main/10">
            <td className="px-2 text-left">{stamp(r.hourStart)}</td><td className="px-2">{r.model}</td>
            <td className="px-2">{r.observedHours24}/24h</td><td className="px-2">{gb(r.predictedBytes)}</td>
            <td className="px-2">{r.reservedMbps.toFixed(4)} Mbps</td>
            <td><button className="min-h-touch cursor-pointer text-highlight" onClick={() => setSelected(selected === r.runId ? undefined : r.runId)}>
              {selected === r.runId ? 'Hide' : 'Explain'}</button></td>
          </tr>)}</tbody>
        </table>
      </div>
      {row && <div><p>{stamp(row.hourStart)} UTC · {row.model}</p><ExplanationView id={job.id} row={row} /></div>}
    </>}
  </div>
}

function Schedules({id, target, last}: Props) {
  const [selected, setSelected] = useState<number>()
  const [pages, setPages] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const before = pages.at(-1)
  const load = useMemo(() => (signal: AbortSignal) =>
    getJson<Schedule[]>('/automatic?limit=11' + (before ? '&before=' + before : ''), signal), [before])
  async function create(form: FormData) {
    setBusy(true)
    setError('')
    try {
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + '/automatic', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id_institution:Number(id), start:new Date(target).toISOString(),
          hours:Number(form.get('hours')), interval_seconds:Number(form.get('interval')),
          limit:Number(form.get('limit')), auto_start:form.has('start')}),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Schedule unavailable')
      setSelected(data.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create schedule')
    } finally {
      setBusy(false)
    }
  }
  if (selected) return <Monitor schedule={selected} back={() => {setPages([]);setSelected(undefined)}} />
  const durations = [1,24,48,72].filter(n => target + (n - 1) * HOUR <= last)
  return <>
    <p className="mt-3 text-control">Institution {id} · {stamp(new Date(target).toISOString())} UTC</p>
    <p className="my-2 text-caption text-support">Each run predicts one historical CESNET hour. The backend continues after this window closes while FastAPI is running.</p>
    <form onSubmit={e=>{e.preventDefault();void create(new FormData(e.currentTarget))}} className="grid items-end gap-3 sm:grid-cols-3">
      <label className="grid gap-1">Duration<select className="form-control" name="hours" defaultValue={durations.includes(24)?24:1}>
        {durations.map(n=><option key={n} value={n}>{n === 1 ? '1 hour' : n/24 + 'D'}</option>)}</select></label>
      <label className="grid gap-1">Run interval<select className="form-control" name="interval" defaultValue="3600">
        <option value="3600">1 hour</option><option value="60">1 minute</option><option value="5">5 seconds · Demo</option></select></label>
      <label className="grid gap-1">Congestion limit<select className="form-control" name="limit" defaultValue="0.05">
        <option value="0.05">5% · Fusion</option><option value="0.01">1% · XGBoost</option></select></label>
      <label className="flex items-center gap-2 self-center"><input type="checkbox" name="start" defaultChecked />Start immediately</label>
      <button className="button-primary" disabled={busy}>Create schedule</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <h3 className="mb-2 mt-5 text-subtitle">Saved schedules</h3>
    <Remote load={load} label="schedules">{data => <>
      {!data.length && <p className="text-support">No schedules saved yet.</p>}
      {data.slice(0,10).map(s => <button key={s.id} disabled={busy} onClick={()=>setSelected(s.id)}
        className="flex w-full cursor-pointer flex-wrap justify-between gap-2 border-t border-main/10 py-3 text-left hover:text-highlight">
        <strong>#{s.id} · Institution {s.id_institution}</strong><span>{stamp(s.start)} UTC</span><span>{s.elapsedHours}/{s.hours}h · {s.status}</span>
      </button>)}
      {!!pages.length && <button className={button} onClick={()=>setPages(pages.slice(0,-1))}>Newer</button>}
      {data.length>10 && <button className={button} onClick={()=>setPages([...pages,data[9]!.id])}>Older</button>}
    </>}</Remote>
  </>
}

export function AutomaticDialog(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  return <>
    <button className="form-control cursor-pointer text-control" onClick={()=>{setOpen(true);dialog.current?.showModal()}}>Automatic prediction</button>
    <Dialog ref={dialog} onClose={()=>setOpen(false)} aria-labelledby="automatic-title"
      className="panel m-auto w-[min(58rem,95%)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-subtitle" id="automatic-title">Automatic prediction</h2>
        <form method="dialog"><button className={button}>Close</button></form>
      </div>
      {open && <Schedules {...props} />}
    </Dialog>
  </>
}
