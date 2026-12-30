import { Dialog } from '@/app/Dialog'
import { SessionList, SimulationPlayer, type Session } from './SimulationPlayer'
import { useMemo, useEffect, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import { loadCatalogue, type Catalogue } from '@/features/forecast/infrastructure/replayRepository'
import type { Scenario } from '../domain/scenario'
import { name, rate, windowCongestion } from './format'

interface Decision {
  hourStart: string
  policy: string
  source: string
  fallback: boolean
  baseBytes: number
  marginBytes: number
  reservedBytes: number
  reservedMbps: number
}
interface Replay {
  policy: string
  targets: number
  missingHours: number
  excludedHours: number
  congestion: number
  reservedGB: number
  shortfallGB: number
  wasteGB: number
  rows: (Decision & { observedBytes: number; shortfallBytes: number; wasteBytes: number })[]
}

const gb = (bytes: number) => (bytes / 1e9).toFixed(4)
const stamp = (iso: string) => iso.slice(0, 16).replace('T', ' ')

function Output({ result, limit }: { result: Decision | Replay; limit: number }) {
  const replay = 'rows' in result ? result : null
  const rows = 'rows' in result ? result.rows : [result]
  return <section className="mt-4 grid gap-3" aria-live="polite">
    <h3 className="text-subtitle text-highlight">{name(result.policy)} · {replay ? 'Historical replay' : 'Next-hour reservation'}</h3>
    {replay && <>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {Object.entries({ 'Reserved GB': replay.reservedGB.toFixed(3), 'Unused GB': replay.wasteGB.toFixed(3),
          'Shortfall GB': replay.shortfallGB.toFixed(3), Congestion: rate(replay.congestion) }).map(([key, v]) =>
          <div key={key} className="rounded-card bg-selected p-3"><dt className="text-caption">{key}</dt><dd className="text-subtitle">{v}</dd></div>)}
      </dl>
      <p className="text-caption text-highlight">{windowCongestion(replay.congestion, limit)}</p>
      <p className="text-caption text-support">{replay.targets} hours evaluated · {replay.missingHours} missing · {replay.excludedHours} excluded by population</p>
    </>}
    <div className="max-h-72 overflow-auto">
      <table className="w-full whitespace-nowrap text-right text-caption tabular-nums">
        <thead className="sticky top-0 bg-panel"><tr>
          {['Hour UTC', 'Source', 'Base GB', 'Margin GB', 'Reserved GB', 'Mbps', ...(replay ? ['Actual GB','Shortfall GB'] : [])].map(h =>
            <th key={h} className="px-2 py-2 first:text-left">{h}</th>)}
        </tr></thead>
        <tbody>{rows.map((r, i) => {
          const outcome = replay?.rows[i]
          return <tr key={r.hourStart} className="border-t border-main/10">
            <td className="px-2 py-2 text-left">{stamp(r.hourStart)}</td>
            <td className="px-2">{name(r.source) ?? r.source.replaceAll('_', ' ')}{r.fallback && ' (fallback)'}</td>
            <td className="px-2">{gb(r.baseBytes)}</td><td className="px-2">{gb(r.marginBytes)}</td>
            <td className="px-2 font-bold text-highlight">{gb(r.reservedBytes)}</td><td className="px-2">{r.reservedMbps.toFixed(4)}</td>
            {outcome && <><td className="px-2">{gb(outcome.observedBytes)}</td><td className="px-2">{gb(outcome.shortfallBytes)}</td></>}
          </tr>
        })}</tbody>
      </table>
    </div>
  </section>
}

function Calculator({ scenario, info, created }: { scenario: Scenario; info: Catalogue; created: (s: Session) => void }) {
  const [source, setSource] = useState("preview")
  const [hours, setHours] = useState(24)
  const save = hours !== 1 && source !== "preview"
  const [result, setResult] = useState<Decision | Replay>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  function clear() {
    pending.current?.abort()
    setBusy(false)
    setResult(undefined)
    setError('')
  }
  async function run(form: FormData) {
    clear()
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    const start = form.get('start') + ':00Z'
    const endpoint = save ? '/simulations' : '/bandwidth/' + (hours === 1 ? 'allocate' : 'simulate')
    const payload = { ...(save ? {source} : {}), id_institution: Number(form.get('institution')), limit: scenario.limit, policy: form.get('policy'),
      ...(hours === 1 ? { target: start } : { start, hours, population: scenario.population }) }
    try {
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + endpoint, {
        method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      })
      const body = await response.json()
      if (!response.ok) throw Error(body.error || 'Allocation unavailable')
      if (!controller.signal.aborted) { if (save) created(body); else setResult(body) }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Allocation unavailable')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  const lastStart = new Date(Date.parse(info.hours.at(-1)!) - (hours - 1) * 3600000)
  return <>
    <p className="my-3 text-support">{scenario.limit * 100}% overall congestion limit · {hours === 1
      ? 'Inference from prior observations only. No actual target is used.'
      : scenario.population + ' test · Rolling hourly decisions. Saved sessions can be reopened from this database.'}</p>
    <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onChange={clear}
      onSubmit={e => { e.preventDefault(); void run(new FormData(e.currentTarget)) }}>
      <label className="grid gap-1">Institution
        <select className="form-control" name="institution" defaultValue="241">{info.institutions.map(id =>
          <option key={id} value={id}>{id}</option>)}</select>
      </label>
      <label className="grid gap-1">Start UTC
        <input type="datetime-local" name="start" className="form-control min-w-0" required step={3600}
          min={info.hours[0]!.slice(0,16)} max={lastStart.toISOString().slice(0,16)} defaultValue="2024-07-10T12:00" />
      </label>
      <label className="grid gap-1">Duration
        <select className="form-control" value={hours} onChange={e=>setHours(Number(e.target.value))}>
          <option value={1}>1h · Inference</option>
          {[1,2,3].map(d=><option key={d} value={d*24}>{d}D · {d * 24} hours</option>)}
        </select>
      </label>
      <label className="grid gap-1">Policy
        <select className="form-control" name="policy" defaultValue="auto">
          <option value="auto">Auto · {name(scenario.winner)}</option>
          {scenario.rows.map(row=><option key={row.policy} value={row.policy}>{name(row.policy)}</option>)}
        </select>
      </label>
      {hours !== 1 && <label className="grid gap-1 sm:col-span-2">Simulation mode
        <select className="form-control" value={source} onChange={e => setSource(e.target.value)}>
          <option value="preview">Quick preview · No save</option>
          <option value="precomputed">Saved session · Recorded forecasts</option>
          <option value="inference">Saved session · Recompute each hour</option>
        </select>
      </label>}
      <button className="button-primary" disabled={busy}>{busy ? 'Working…' : save ? 'Create session' : 'Calculate reservation'}</button>
    </form>
    {error && <p role="alert" className="mt-3 text-highlight">{error}</p>}
    {result && <Output result={result} limit={scenario.limit} />}
  </>
}

export function AllocationDialog({ scenario }: { scenario: Scenario }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'new' | 'list' | Session | number>('new')
  const load = useMemo(() => (signal: AbortSignal) => getJson<Session>('/simulations/' + view, signal), [view])
  return <>
    <button className="button-primary" onClick={() => { setOpen(true); dialog.current?.showModal() }}>Allocate bandwidth</button>
    <Dialog ref={dialog} className="panel m-auto w-[min(66rem,95%)]"
      aria-labelledby="allocation-title" onClose={()=>{setOpen(false); setView('new')}}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-subtitle" id="allocation-title">Dynamic bandwidth allocation</h2>
        <form method="dialog"><button className="form-control cursor-pointer">Close</button></form>
      </div>
      {open && <>
        <div className="my-3 flex flex-wrap gap-2">
          <button className="form-control cursor-pointer" disabled={view === 'new'} onClick={()=>setView('new')}>New allocation</button>
          <button className="form-control cursor-pointer" disabled={view === 'list'} onClick={()=>setView('list')}>Saved simulations</button>
        </div>
        {view === 'new' ? <Remote load={loadCatalogue} label="institutions">{info =>
          <Calculator scenario={scenario} info={info} created={setView} />}</Remote>
          : view === 'list' ? <SessionList select={setView} />
          : typeof view === 'number' ? <Remote load={load} label="session">{s => <SimulationPlayer initial={s} />}</Remote>
          : <SimulationPlayer initial={view} />}
      </>}
    </Dialog>
  </>
}
