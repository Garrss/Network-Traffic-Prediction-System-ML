import { createPortal } from 'react-dom'
import { exampleSession } from './exampleSession'
import { SessionList, SimulationPlayer, type Session } from './SimulationPlayer'
import { useMemo, useEffect, useRef, useState } from 'react'
import { getJson, Remote } from '@/app/Remote'
import { loadCatalogue, type Catalogue } from '@/features/forecast/infrastructure/replayRepository'
import type { Report, Mode, Population } from '../domain/scenario'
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
      <p className="text-caption text-support">{replay.targets} {replay.targets===1?'hour':'hours'} evaluated · {replay.missingHours} missing · {replay.excludedHours} excluded by population</p>
    </>}
    <div className="grid gap-2 md:hidden">
      {rows.map((row,i)=>{
        const outcome = replay?.rows[i]
        return <article key={row.hourStart} className="panel">
          <h4 className="font-bold">{stamp(row.hourStart)} UTC</h4>
          <p className="text-caption text-support">{name(row.source)}{row.fallback && ' (fallback)'}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 tabular-nums">
            {Object.entries({
              'Base GB':gb(row.baseBytes),'Margin GB':gb(row.marginBytes),'Reserved GB':gb(row.reservedBytes),Mbps:row.reservedMbps.toFixed(4),
              ...(outcome && {'Actual GB':gb(outcome.observedBytes),'Shortfall GB':gb(outcome.shortfallBytes)}),
            }).map(([label,value])=><div key={label}><dt className="text-caption text-support">{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </article>
      })}
    </div>
    <div className="hidden max-h-72 overflow-auto md:block" tabIndex={0} role="region" aria-label="Reservation details">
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

const toggle = 'form-control cursor-pointer aria-pressed:bg-selected aria-pressed:text-highlight aria-pressed:border-action'
type Settings = {report:Report; population:Population; mode:Mode; onPopulation:(p:Population)=>void; onChange:(m:Mode)=>void}
function Calculator({ report,population,mode,onPopulation,onChange, info, created }: Settings & { info: Catalogue; created: (s: Session) => void }) {
  const limit = mode==='matched' ? .05 : mode
  const scenario = report.scenarios.find(s=>s.population===population && s.limit===limit)!
  const [source, setSource] = useState("precomputed")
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
  return <form className="grid grid-cols-1 gap-4" onChange={clear}
    onSubmit={e => { e.preventDefault(); void run(new FormData(e.currentTarget)) }}>
    <section className="panel grid grid-cols-1 gap-4 border border-main/10 md:grid-cols-2">
      <div className="col-span-full"><h2 className="text-subtitle">New allocation</h2>
        <p className="mt-1 text-caption text-support">Reserve hourly bandwidth for one institution.</p></div>
      <label className="grid gap-1">Institution
        <select name="institution" className="form-control w-full" defaultValue="241">
          {info.institutions.map(id=><option key={id} value={id}>Institution {id}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1">Start UTC
        <input type="datetime-local" name="start" className="form-control w-full min-w-0" required step={3600}
          min={info.hours[0]!.slice(0,16)} max={lastStart.toISOString().slice(0,16)} defaultValue="2024-07-10T12:00" />
      </label>
      <label className="grid gap-1">Congestion limit
        <select className="form-control" value={limit} onChange={e=>onChange(Number(e.target.value) as Mode)}>
          <option value={.01}>1% · Overall</option><option value={.05}>5% · Overall</option>
        </select>
      </label>
      <label className="grid gap-1">Reservation policy
        <select className="form-control" name="policy" defaultValue="auto" key={population+limit}>
          <option value="auto">Auto · {name(scenario.winner)}</option>
          {scenario.rows.map(row=><option key={row.policy} value={row.policy}>{name(row.policy)}</option>)}
        </select>
      </label>
      <fieldset className="grid min-w-0 grid-cols-4 gap-1">
        <legend className="mb-1">Duration</legend>
        {[1,24,48,72].map(h=><button key={h} type="button" aria-pressed={hours===h} onClick={()=>{clear();setHours(h)}}
          className={toggle+' px-1 aria-pressed:bg-action aria-pressed:text-inverse'}>{h===1?'1h':h/24+'D'}</button>)}
      </fieldset>
      {hours!==1 && <>
        <fieldset className="grid min-w-0 grid-cols-2 gap-2">
          <legend className="mb-1">Evaluation population</legend>
          {(['shared','operational'] as const).map(p=><button type="button" key={p} aria-pressed={population===p}
            className={toggle+' px-1'} onClick={()=>{clear();onPopulation(p)}}>{p==='shared'?'Shared Test':'Operational Test'}</button>)}
        </fieldset>
        <fieldset className="col-span-full grid min-w-0 grid-cols-3 gap-1">
          <legend className="mb-1">Simulation mode</legend>
          {Object.entries({preview:'Quick preview',precomputed:'Recorded',inference:'Recompute'}).map(([key,title])=>
            <button type="button" key={key} className={toggle+' px-1 text-caption'} aria-pressed={source===key}
              onClick={()=>{clear();setSource(key)}}>{title}</button>)}
        </fieldset>
      </>}
    </section>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-highlight/30 bg-selected p-5">
      <div><strong className="text-highlight">{hours} h　/　{hours===1?'One hour':population+' test'}　/　{limit*100}% limit</strong>
        <p className="mt-1 text-support">{hours===1?'Uses prior observations only. No session is saved.':save?
          (source==='precomputed'?'Save a session using recorded forecasts.':'Recompute forecasts each hour in a saved session.'):'Preview only. No session is saved.'}</p></div>
      <button className="button-primary px-6" disabled={busy}>{busy?'Working…':save?'Create session':hours===1?'Calculate reservation':'Run preview'}</button>
    </section>
    {error && <p role="alert" className="text-highlight">{error}</p>}
    {result && <Output result={result} limit={limit} />}
  </form>
}

export function Allocation({header,...settings}:Settings & {header:HTMLDivElement|null}) {
  const [view,setView] = useState<'new'|'list'|'examples'|Session|number>('new')
  const load = useMemo(()=>(signal:AbortSignal)=>getJson<Session>('/simulations/'+view,signal),[view])
  const select = (next:typeof view) => { setView(next); window.scrollTo(0,0) }
  return <>
    {header && createPortal(<div className="grid grid-cols-2 gap-2 md:flex">
      <button className={toggle} aria-pressed={view==='examples'} onClick={()=>select('examples')}>Examples</button>
      <button className={toggle} aria-pressed={view==='list'} onClick={()=>select('list')}>Saved sessions</button>
    </div>,header)}
    {view==='new'?<Remote load={loadCatalogue} label="institutions">{info=>
      <Calculator {...settings} info={info} created={select}/>}</Remote>
      :view==='list'?<section className="panel"><h2 className="text-subtitle">Saved sessions</h2><SessionList select={select}/></section>
      :view==='examples'?<section className="panel grid gap-3"><h2 className="text-subtitle">Examples</h2>
        <p className="text-support">Institution 241 · Fusion × 3 · 10 Jul 2024 · Local playback only. No changes to saved sessions.</p>
        {['Ready','First step','Paused','Completed'].map((title,i)=><button key={title} className={toggle}
          onClick={async()=>select(await exampleSession([0,1,12,24][i]!))}>{title}</button>)}
      </section>
      :typeof view==='number'?<Remote load={load} label="session">{s=><SimulationPlayer initial={s}/>}</Remote>
      :<SimulationPlayer initial={view}/>}
    {view!=='new' && <button className={toggle+' self-start'} onClick={()=>select('new')}>New allocation</button>}
  </>
}
