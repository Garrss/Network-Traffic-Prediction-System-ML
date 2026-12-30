import { timeline } from '../application/timeline'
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

const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ')
const gb = (bytes: number) => (bytes / 1e9).toFixed(4)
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
      <span>{s.elapsedHours}/{s.hours}h · {s.status}</span>
    </button>)}
    <div className="mt-3 flex gap-3">
      {!!pages.length && <button className={button} onClick={() => setPages(pages.slice(0, -1))}>Newer</button>}
      {sessions.length > 10 && <button className={button} onClick={() => setPages([...pages, sessions[9]!.id])}>Older</button>}
    </div>
  </>}</Remote>
}

function Comparison({ session }: { session: Session }) {
  const [hover, setHover] = useState<number>()
  const { peak, slots } = timeline(session.start, session.hours, session.rows)
  const selected = slots[hover ?? session.elapsedHours - 1]
  const height = (bytes: number) => (100 * bytes / peak) + '%'
  return <figure aria-label="Hourly traffic comparison" onMouseLeave={() => setHover(undefined)}>
    <figcaption className="flex flex-wrap justify-between gap-2 text-caption">
      <span>{selected ? stamp(selected.hourStart) + ' UTC' : 'No observation selected'} · GB</span>
      <span>▥ Reserved {selected && gb(selected.reservedBytes)}</span>
      <span className="text-main">━ Actual {selected && gb(selected.observedBytes)}</span>
      <span className="text-highlight">● Predicted {selected && gb(selected.predictedBytes)}</span>
    </figcaption>
    <div className="mt-2 flex h-28 gap-px border-b border-main/20 bg-main/5">
      {slots.map((row, i) => row
        ? <button key={i} className="relative flex-1 cursor-pointer hover:bg-main/10 focus:bg-main/10"
            onFocus={() => setHover(i)} onBlur={() => setHover(undefined)} onMouseEnter={() => setHover(i)}
            aria-label={stamp(row.hourStart) + ' UTC, reserved ' + gb(row.reservedBytes) + ', actual ' + gb(row.observedBytes) + ', predicted ' + gb(row.predictedBytes) + ' GB'}>
            <span className="absolute inset-x-0 bottom-0 bg-support/40" style={{height:height(row.reservedBytes)}} />
            <span className="absolute inset-x-0 h-0.5 bg-main" style={{bottom:height(row.observedBytes)}} />
            <span className="absolute left-1/2 size-1.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-highlight" style={{bottom:height(row.predictedBytes)}} />
          </button>
        : <span key={i} className={'flex-1 ' + (i < session.elapsedHours ? 'bg-main/10' : '')} />)}
    </div>
    <div className="flex justify-between text-caption text-support"><span>Hour 1</span><span>Hour {session.hours}</span></div>
  </figure>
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
  const latest = session.rows.toReversed()

  async function send(action: string) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const reload = action === 'reload'
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + '/simulations/' + id + (reload ? '' : '/control'), {
        signal: controller.signal, method: reload ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: reload ? undefined : JSON.stringify({ action, revision }),
      })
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
    if (!playing || busy || status !== 'running') return
    const timer = window.setTimeout(() => void send('step'), 1000)
    return () => window.clearTimeout(timer)
  }, [playing, busy, status, revision])

  const controls = [
    ['Reserved GB', metrics.reservedGB.toFixed(3)], ['Unused GB', metrics.wasteGB.toFixed(3)],
    ['Shortfall GB', metrics.shortfallGB.toFixed(3)], ['Congestion', metrics.congestion === null ? '—' : rate(metrics.congestion)],
    ['MAE GB', metrics.maeGB?.toFixed(4) ?? '—'], ['RMSE GB', metrics.rmseGB?.toFixed(4) ?? '—'],
    ['WAPE', metrics.wape === null ? '—' : rate(metrics.wape)], ['Fallback hours', metrics.fallbackHours],
  ]
  return <section className="grid gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-subtitle">#{id} · Institution {session.id_institution} · {name(session.policy)} · {session.limit*100}%</h3>
      <strong className="text-highlight" role="status">{session.elapsedHours}/{session.hours}h · {status}</strong>
    </div>
    <p className="text-caption text-support">{stamp(session.start)} UTC · {session.population} · {session.source} · {metrics.targets} evaluated</p>
    {metrics.congestion !== null && <p className="text-caption text-highlight">{windowCongestion(metrics.congestion, session.limit)}</p>}
    <progress aria-label="Elapsed simulation hours" className="w-full accent-current text-highlight" max={session.hours} value={session.elapsedHours} />
    <div className="flex flex-wrap gap-2">
      {!ended && !error && <>
        {playing ? <button className="button-primary" disabled={busy} onClick={() => void send('pause')}>Pause</button>
          : <button className="button-primary" disabled={busy} onClick={() => status === 'running' ? setPlaying(true) : void send(status === 'pending' ? 'start' : 'resume')}>Play</button>}
        <button className={button} disabled={busy || playing} onClick={() => void send('step')}>Step 1 hour</button>
        <button className={button} disabled={busy} onClick={() => void send('finish')}>Finish all</button>
        <button className={button} disabled={busy} onClick={() => {
          if (window.confirm('Cancel this simulation permanently? Recorded hours will remain available.')) void send('cancel')
        }}>Cancel session</button>
      </>}
      <button className={button} disabled={busy || playing} onClick={() => void send('reload')}>Reload</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!ended && <p className="text-caption text-support">Playback advances while this view is open. Use Pause to save a paused status before leaving.</p>}
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">{controls.map(([key, value]) =>
      <div key={key} className="rounded-card bg-selected p-2"><dt className="text-caption">{key}</dt><dd className="text-subtitle">{value}</dd></div>)}</dl>
    {!!session.rows.length && <Comparison session={session} />}
    {!!session.skipped.length && <details><summary className="cursor-pointer">{session.skipped.length} hours skipped</summary>
      {session.skipped.map(r => <p className="text-caption" key={r.hourStart}>{stamp(r.hourStart)} UTC · {reasons[r.reason]}</p>)}</details>}
    {!!latest.length && <div className="max-h-64 overflow-auto"><table className="w-full whitespace-nowrap text-right text-caption tabular-nums">
      <thead className="sticky top-0 bg-panel"><tr>{['Hour UTC','Model','Predicted GB','Reserved GB','Mbps','Actual GB','Shortfall GB'].map(h =>
        <th key={h} className="px-2 py-2 first:text-left">{h}</th>)}</tr></thead>
      <tbody>{latest.map(r => <tr key={r.hourStart} className="border-t border-main/10">
        <td className="px-2 py-2 text-left">{stamp(r.hourStart)}</td>
        <td className="px-2">{name(r.model) ?? r.model.replaceAll('_', ' ')}{r.fallback && ' (fallback)'}</td>
        <td className="px-2">{gb(r.predictedBytes)}</td><td className="px-2 text-highlight">{gb(r.reservedBytes)}</td>
        <td className="px-2">{r.reservedMbps.toFixed(4)}</td><td className="px-2">{gb(r.observedBytes)}</td>
        <td className="px-2">{gb(r.shortfallBytes)}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}
