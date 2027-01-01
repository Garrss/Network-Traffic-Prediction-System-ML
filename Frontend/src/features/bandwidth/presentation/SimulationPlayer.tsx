import { StatusBadge, HourProgress } from '@/app/Feedback'
import { ConfirmDialog } from '@/app/Dialog'
import { exampleSession } from './exampleSession'
import { ReservationTimeline, HourlyAllocation, panel, stamp } from './ReservationTimeline'
import { useEffect, useMemo, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import { name, rate, windowCongestion } from './format'

export interface SessionSummary {
  id: number
  id_institution: number
  hours: number
  elapsedHours: number
  start: string
  policy: string
  status: string
  population: string
  source: string
  limit: number
  revision: number
}

export interface Session extends SessionSummary {
  metrics: {
    targets: number
    fallbackHours: number
    congestion: number | null
    reservedGB: number
    wasteGB: number
    shortfallGB: number
    maeGB: number | null
    rmseGB: number | null
    wape: number | null
  }
  skipped: {hourStart: string; reason: string}[]
  rows: {
    hourStart: string; model: string; fallback: boolean; predictedBytes: number; observedBytes: number
    reservedBytes: number; reservedMbps: number; shortfallBytes: number
  }[]
}

const button = 'form-control cursor-pointer disabled:opacity-50'
const reasons: Record<string, string> = {
  missing_target: 'No actual observation', missing_previous: 'Missing previous hour',
  missing_weekly: 'Missing weekly lag', no_forecast: 'No recorded forecast',
  shared_only: 'Fallback excluded from Shared Test',
}

export function SessionList({ select }: {select: (id: number) => void}) {
  const [pages, setPages] = useState<number[]>([])
  const before = pages.at(-1)
  const path = '/simulations?limit=11' + (before ? '&before=' + before : '')
  const load = useMemo(() => (signal: AbortSignal) => getJson<SessionSummary[]>(path, signal), [path])
  return <Remote load={load} label="saved simulations">{sessions => <>
    {!sessions.length && <p className="my-4 text-support">No saved sessions in this database.</p>}
    {sessions.slice(0, 10).map(s => <button key={s.id} onClick={() => select(s.id)}
      className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 border-b border-main/10 py-3 text-left hover:text-highlight">
      <strong>#{s.id} · Institution {s.id_institution}</strong>
      <span>{stamp(s.start)} UTC · {name(s.policy)} · {s.source}</span>
      <span>{s.elapsedHours}/{s.hours}h <StatusBadge status={s.status} /></span>
    </button>)}
    <div className="mt-3 flex gap-3">
      {!!pages.length && <button className={button} onClick={() => setPages(pages.slice(0, -1))}>Newer</button>}
      {sessions.length > 10 && <button className={button} onClick={() => setPages([...pages, sessions[9]!.id])}>Older</button>}
    </div>
  </>}</Remote>
}

export function SimulationPlayer({ initial }: {initial: Session}) {
  const [session, setSession] = useState(initial)
  const [playing, setPlaying] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const { id, revision, status, metrics } = session
  const ended = ['cancelled', 'completed', 'failed'].includes(status)
  const dialog = useRef<HTMLDialogElement>(null)
  const [confirming,setConfirming] = useState(false)
  const [conflict,setConflict] = useState(false)
  const local = session.source==='example'
  const ready = status==='pending' || status==='ready'
  const label = ready?'Ready':status[0]!.toUpperCase()+status.slice(1)

  async function send(action: string) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      if (local) {
        const elapsed = action==='finish'?session.hours:session.elapsedHours+Number(action==='step')
        const next = action==='cancel'?'cancelled':action==='pause'?'paused':action==='step'?status==='running'?'running':'paused':'running'
        const updated = await exampleSession(elapsed,next)
        setSession(updated)
        setPlaying(updated.status==='running')
        return
      }
      const reload = action === 'reload'
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + '/simulations/' + id + (reload ? '' : '/control'), {
        signal: controller.signal, method: reload ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: reload ? undefined : JSON.stringify({ action, revision }),
      })
      setConflict(response.status===409)
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Unable to update session')
      setSession(data)
      if (action === 'start' || action === 'resume') setPlaying(true)
      if (action === 'pause' || action === 'reload' || data.status === 'completed' || data.status === 'cancelled') setPlaying(false)
    } catch (err) {
      setPlaying(false)
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Simulation unavailable')
    } finally {
      pending.current = null
      setBusy(false)
    }
  }

  useEffect(() => {
    if (confirming || !playing || busy || status !== 'running') return
    const timer = window.setTimeout(() => void send('step'), 1000)
    return () => window.clearTimeout(timer)
  }, [playing, busy, status, revision, confirming])

  const additional = [
    ['MAE GB', metrics.maeGB?.toFixed(4) ?? '—'], ['RMSE GB', metrics.rmseGB?.toFixed(4) ?? '—'],
    ['WAPE', metrics.wape == null ? '—' : rate(metrics.wape)], ['Fallback hours', metrics.fallbackHours],
  ]
  return <section className="grid grid-cols-1 gap-3.5 wrap-anywhere">
    <div>
      <h2 className="text-metric font-bold text-highlight" role="status">Session {id} <StatusBadge status={label} /></h2>
      <p className="text-caption text-support">{stamp(session.start)} UTC / {new Date(session.start).toLocaleTimeString('en-GB',{timeZone:'Europe/Prague',hour:'2-digit',minute:'2-digit'})} CEST
       　·　{session.population==='shared'?'Shared':'Operational'} Test　·　{name(session.policy)}{session.policy==='fusion' && session.limit===.05?' × 3':''}　·　{session.limit*100}% limit</p>
      <p className="text-caption text-support">Institution {session.id_institution} · {local?'Local example · Not saved':session.source}</p>
    </div>
    {error && <div role="alert" className={panel}>
      <h3 className="text-subtitle text-highlight">{conflict?'Session conflict':'Database unavailable'}</h3>
      <p>{conflict?'This session changed elsewhere. Reload before continuing.':error}</p>
    </div>}
    {ended && status!=='completed' && <p role="status" className="text-highlight">Playback stopped. Recorded hours remain available.</p>}
    <ReservationTimeline {...session}/>
    <div className={panel}>
      <div className="mb-2"><HourProgress label="Elapsed simulation hours" value={session.elapsedHours} total={session.hours} /></div>
      {!ended && !error && <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {playing?<button className="button-primary" disabled={busy} onClick={()=>void send('pause')}>Pause</button>
          :<button className="button-primary" disabled={busy} onClick={()=>status==='running'?setPlaying(true):void send(ready?'start':'resume')}>
            <span aria-hidden="true">▷</span>{ready?'Play':'Resume'}</button>}
        <button className={button} disabled={busy||playing} onClick={()=>void send('step')}>Step 1 hour</button>
        <button className={button} disabled={busy} onClick={()=>void send('finish')}>Finish all</button>
        <button className={button} disabled={busy} onClick={()=>{setConfirming(true);dialog.current?.showModal()}}>Cancel session</button>
      </div>}
      {error && <button className="button-primary" disabled={busy} onClick={()=>void send('reload')}>Reload</button>}
    </div>
    {!!session.skipped.length && <details><summary className="cursor-pointer">{session.skipped.length} {session.skipped.length===1?'hour':'hours'} skipped</summary>
      {session.skipped.map(r=><p key={r.hourStart}>{stamp(r.hourStart)} UTC · {reasons[r.reason] ?? r.reason}</p>)}</details>}
    <HourlyAllocation rows={session.rows}/>
    <details className={panel}>
      <summary className="cursor-pointer">Session details</summary>
      {metrics.congestion!==null && <p className="my-3 text-support">{windowCongestion(metrics.congestion,session.limit)}</p>}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{additional.map(([key,value])=>
        <div key={key}><dt className="text-support">{key}</dt><dd>{value}</dd></div>)}</dl>
      {!ended && !local && <button className={button+' mt-3'} disabled={busy||playing} onClick={()=>void send('reload')}>Reload</button>}
    </details>
    <ConfirmDialog dialog={dialog} title={`Cancel session ${id}?`} keep="Keep session"
      description="This stops playback permanently. Recorded hours will remain available."
      onClose={() => setConfirming(false)} onConfirm={() => void send('cancel')} />
  </section>
}
