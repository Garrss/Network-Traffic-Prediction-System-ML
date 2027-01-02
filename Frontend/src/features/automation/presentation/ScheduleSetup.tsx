import { useEffect, useRef, useState } from 'react'
import { savedForecasts, type Catalogue } from '../../forecast/infrastructure/replayRepository'
import { HOUR } from '../../forecast/application/replay'
import { useSession } from './SessionProvider'

export interface SetupProps {
  id: string
  target: number
  last: number
  saved: boolean
  catalogue: Catalogue
}

const durations = [1, 24, 48, 72] as const
const intervals = ['1 hour', '1 minute', '5s demo']
const policies = ['5% · Fusion', '1% · XGBoost']
const seconds = [3600, 60, 5] as const
const stamp = (ms: number, year = false) => new Date(ms).toLocaleDateString('en-GB', {
  timeZone: 'UTC', day: 'numeric', month: 'short', year: year ? 'numeric' : undefined,
}) + ' · ' + new Date(ms).toISOString().slice(11,16)

function elapsed(n: number) {
  if (!n) return 'Immediately'
  if (n % 3600 === 0) return n / 3600 + ' hr'
  return [n >= 60 && Math.floor(n / 60) + 'm', n % 60 && n % 60 + 's'].filter(Boolean).join(' ')
}

function Choices({title, labels, value, select, disabled}: {
  title: string; labels: string[]; value: number; select: (index: number) => void; disabled?: (index: number) => boolean
}) {
  return <fieldset className="min-w-0">
    <legend className="mb-2 text-control">{title}</legend>
    <div className="flex gap-2 max-sm:gap-1.5">
      {labels.map((label,i) => <button key={label} type="button" aria-pressed={i === value}
        disabled={disabled?.(i)} onClick={() => select(i)}
        className="min-h-12 min-w-0 flex-1 cursor-pointer rounded-control border border-line-control/60 bg-input px-1 text-control max-sm:text-label enabled:hover:border-highlight disabled:cursor-not-allowed disabled:opacity-45 aria-pressed:border-highlight aria-pressed:bg-selected aria-pressed:text-highlight">{label}</button>)}
    </div>
  </fieldset>
}

export function ScheduleSetup({id, target, last, saved, catalogue, monitor, onBusy}: SetupProps & {
  monitor: (id: number) => void; onBusy: (busy: boolean) => void
}) {
  const {dispatch,follow} = useSession()
  const [institution, setInstitution] = useState(id)
  const [duration, setDuration] = useState(target + 23 * HOUR <= last ? 1 : 0)
  const [speed, setSpeed] = useState(0)
  const [policy, setPolicy] = useState(new URLSearchParams(window.location.hash.split('?')[1]).get('policy')==='1'?1:0)
  const [auto, setAuto] = useState(true)
  const [state, setState] = useState<'edit'|'loading'|'done'|'error'>('edit')
  const [error, setError] = useState('')
  const [reviewSettings,setReviewSettings]=useState(false)
  const [created, setCreated] = useState<number>()
  const request = useRef<AbortController | null>(null)
  const submission = useRef<{body:string;id:string} | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const hours = durations[duration]!
  const interval = seconds[speed]!
  const end = target + (hours - 1) * HOUR
  const first = 'Institution ' + institution + ' · ' + stamp(target,true) + ' UTC'

  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    if (state !== 'edit') heading.current?.focus()
    if (state !== 'done' || !created) return
    const timer = window.setTimeout(() => monitor(created), 1800)
    return () => window.clearTimeout(timer)
  }, [state, created, monitor])

  async function create() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    setReviewSettings(false)
    setState('loading')
    onBusy(true)
    try {
      if (saved) {
        const rows = await savedForecasts(institution)()
        if (signal.aborted) return
        const series = new Map(rows.map(row => [Date.parse(row.hourStart),row]))
        if (!series.has(target)) throw Error('No forecast for the first hour. Choose another institution or target.')
        dispatch({type:'start', source:{saved, catalogue, series, xgbOnly:policy === 1},
          institution, target, intervalMs:interval*1000, hours, paused:!auto, now:Date.now()})
        return
      }
      const payload = {id_institution:Number(institution), start:new Date(target).toISOString(),
        hours, interval_seconds:interval, limit:policy === 0 ? .05 : .01, auto_start:auto}
      const body = JSON.stringify(payload)
      if (submission.current?.body !== body) submission.current = {body,id:crypto.randomUUID()}
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + '/automatic', {
        method:'POST', headers:{'Content-Type':'application/json'}, signal,
        body:JSON.stringify({...payload,request_id:submission.current.id}),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok) {
        setReviewSettings(['review_selection','review_settings'].includes(data?.recovery))
        throw Error(typeof data?.error==='string'?data.error:'Service unavailable. Settings retained.')
      }
      if (!Number.isSafeInteger(data?.id) || data.id <= 0 || typeof data.sessionKey!=='string' || !data.sessionKey)
        throw Error('Save not confirmed. Retry to check the same request.')
      if (!signal.aborted) {
        submission.current=null
        follow(data)
        setCreated(data.id)
        setState('done')
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setError(signal.aborted || err instanceof TypeError ? 'Connection lost. Retry here to check the same request.'
        : err instanceof Error ? err.message : 'Service unavailable. Settings retained.')
      setState('error')
    } finally {
      request.current = null
      if (!controller.signal.aborted) onBusy(false)
    }
  }

  if (state !== 'edit') return <div className="grid min-h-[65dvh] py-6 place-items-center">
    <section className="grid min-h-[28.5rem] w-full max-w-lg content-start gap-4 rounded-panel border border-divider bg-panel p-6">
      <p className="text-label tracking-wide text-highlight">CESNET　/　HISTORICAL REPLAY</p>
      <h2 ref={heading} tabIndex={-1} className="mt-3 text-heading">{state === 'loading' ? 'Creating schedule…' :
        state === 'error' ? 'Could not save' : auto ? 'Schedule started' : 'Schedule saved'}</h2>
      <p className="text-support">{first}</p>
      <strong>{hours}h　/　{intervals[speed]}　/　{policies[policy]}</strong>
      <div className="my-4 h-1.5 rounded-full bg-main/15" aria-hidden="true">
        {state !== 'error' && <div className={'h-full rounded-full bg-prediction ' + (state === 'loading' ? 'w-2/5 motion-safe:animate-pulse' : '')}/>}
      </div>
      {state === 'loading' ? <><strong role="status">Waiting for the server…</strong><p className="text-support">Keep this window open until confirmed.</p></>
        : state === 'error' ? <>
          <strong role="alert" className="wrap-anywhere">{error}</strong>
          <p className="text-support">{reviewSettings?'Review the schedule settings before saving.':'Retry checks the same request.'}</p>
          {!reviewSettings && <button className="button-primary mt-4" onClick={create}>Retry</button>}
          <button className="form-control cursor-pointer" onClick={() => setState('edit')}>Edit settings</button>
        </> : <>
          <strong role="status">{auto ? 'Waiting for the first forecast.' : 'Resume the saved schedule to begin.'}</strong>
          <p className="text-support">Available in Saved schedules.</p>
          <button className="button-primary mt-4" onClick={() => monitor(created!)}>View schedule</button>
        </>}
    </section>
  </div>

  return <>
    <h2 className="mt-6 text-heading md:text-[2.25rem] md:leading-[2.875rem]">Automatic prediction</h2>
    <p className="mt-2 text-support md:text-base"><span className="max-md:hidden">Schedule one-hour forecasts using historical CESNET traffic.</span>
      <span className="md:hidden">One historical hour per run.</span></p>
    <form onSubmit={e=>{e.preventDefault(); void create()}}
      className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-[1.35fr_1fr] lg:gap-5">
      <div className="grid min-w-0 content-start gap-6 rounded-panel border border-divider bg-panel px-4 py-5 md:px-6 lg:min-h-[32.125rem]">
        <div className="border-b border-main/20 pb-4">
          <select className="max-w-full cursor-pointer rounded bg-panel text-[1.1875rem] font-bold" aria-label="Institution"
            value={institution} onChange={e=>setInstitution(e.target.value)}>
            {catalogue.institutions.map(key=><option key={key} value={key}>Institution {key}</option>)}
          </select>
          <p className="mt-1.5 text-support max-sm:text-caption">First target　/　{stamp(target,true)} UTC</p>
        </div>
        <Choices title="Replay duration" value={duration} select={setDuration}
          labels={['1 hr','1 day','2 days','3 days']} disabled={i=>target+(durations[i]!-1)*HOUR > last}/>
        <Choices title="Run interval" value={speed} select={setSpeed} labels={intervals}/>
        <Choices title="Congestion limit" value={policy} select={setPolicy} labels={policies}/>
        <div>
          <button type="button" role="switch" aria-checked={auto} onClick={()=>setAuto(!auto)}
            className="flex min-h-touch w-full cursor-pointer items-center justify-between text-control">
            Start immediately
            <span aria-hidden="true" className={'rounded-full p-1 ' + (auto ? 'bg-action' : 'bg-main/20')}>
              <span className={'block size-5 rounded-full bg-inverse ' + (auto ? 'ml-5' : 'mr-5')}/>
            </span>
          </button>
          <p className="mt-1 text-support md:max-lg:hidden">{auto ? 'The first run starts when you create it.' : 'Resume the saved schedule to begin.'}</p>
        </div>
      </div>
      <section aria-label="Schedule preview" className="flex min-w-0 flex-col rounded-panel border border-divider bg-panel px-4 py-5 md:px-6">
        <h3 className="text-[1.1875rem] font-bold">Schedule preview</h3>
        <strong className="mt-4 text-[1.875rem] font-bold leading-9 text-highlight">{hours} target hour{hours === 1 ? '' : 's'}</strong>
        <p className="mt-2 text-support">{stamp(target)} → {stamp(end)} UTC</p>
        <div aria-hidden="true" className="mt-5 flex h-6 gap-px md:gap-0.5">
          {Array.from({length:hours},(_,i)=><span key={i} className={'max-w-7 flex-1 rounded-xs ' + (i ? 'bg-highlight/30' : 'bg-prediction')}/>)}
        </div>
        <p className="mt-2 text-caption text-support">One mark per historical hour</p>
        <dl aria-live="polite" className="mt-5 grid grid-cols-[1fr_auto] gap-3 text-support [&_dd]:text-right [&_dd]:text-control [&_dd]:text-main">
          <dt>First run</dt><dd>{auto ? 'On creation' : 'On resume'}</dd>
          <dt>Time to last start</dt><dd>{elapsed((hours-1)*interval)}</dd>
          <dt>Reservation policy</dt><dd>{policies[policy]}</dd>
        </dl>
        <div className="mt-auto pt-6 lg:pb-5 text-caption text-support">
          <p className="mb-2 max-lg:hidden">Timing excludes processing delays.</p>
          <p>{saved ? 'Local demo · Keep this tab open. No server job is created.' : 'Runs continue while the server is online.'}</p>
          <button className="button-primary mt-5 w-full min-h-12">{auto ? 'Create schedule' : 'Save paused schedule'}</button>
        </div>
      </section>
    </form>
    <p className="mt-8 text-caption text-support max-lg:hidden">CESNET-TimeSeries24　/　All target times in UTC</p>
  </>
}
