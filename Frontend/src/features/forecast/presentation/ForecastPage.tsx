import { DynamicForecast } from './DynamicForecast'
import { useSession } from '@/features/automation/presentation/SessionProvider'
import { ReplayControls } from '@/features/automation/presentation/ReplayControls'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/app/Icon'
import { useRemote } from '@/app/Remote'
import { forecastsFor, loadCatalogue, savedCatalogue, savedForecasts, type Catalogue } from '../infrastructure/replayRepository'
import { amount, date, HOUR, indexForecasts, interval, replayWindow, time, timeZone, type Unit } from '../application/replay'
import type { HourlyForecast } from '../domain/forecast'
import { AutomaticDialog } from './AutomaticDialog'
import { TrafficChart } from './TrafficChart'
import { Details, History, Metric, ReplayFilters, ReplayStatus, type Selection } from './ReplayPanels'

const initial = Date.parse('2024-07-10T12:00:00Z')
const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16)
type Header = { header: HTMLDivElement | null }

export function ForecastPage({ header }: Header) {
  const { session } = useSession()
  const [saved, setSaved] = useState(session?.source.saved ?? false)
  const { data, retry } = useRemote(saved ? savedCatalogue : loadCatalogue, 'forecast catalogue')
  if (!data && !session) return <ReplayStatus retry={retry} onAlternative={() => setSaved(!saved)}
    alternative={saved ? 'Connect to service' : 'Open saved replay'} />
  return <Replay header={header} info={session?.source.catalogue ?? data!} saved={saved} reconnect={() => setSaved(false)} />
}

function Replay({ info, header, saved, reconnect }: Header & { info: Catalogue; saved: boolean; reconnect: () => void }) {
  const {session, dispatch} = useSession()
  const institutions = useMemo(() => info.institutions.map(String), [info])
  const hours = useMemo(() => info.hours.map(Date.parse).sort((a,b) => a-b), [info])
  const query=new URLSearchParams(window.location.hash.split('?')[1])
  const requested=query.get('institution')??''
  const timeRequested=Number(query.get('target'))
  const linked=query.has('setup') && institutions.includes(requested) && hours.includes(timeRequested)
  const defaults = linked ? {id:requested,target:timeRequested} : {
    id: institutions.includes('241') ? '241' : institutions[0]!,
    target: hours.includes(initial) ? initial : hours[0]!,
  }
  const [manual, setSelection] = useState<Selection>(() => session ? {id: session.institution, target: session.target} : defaults)
  const selection: Selection = session ? {id: session.institution, target: session.target} : manual
  const { id, target, example } = selection
  const [unit, setUnit] = useState<Unit>('GB')
  const [setup,setSetup] = useState(!session && query.has('setup') && (linked || !requested))
  const [filters, setFilters] = useState(false)
  const [details, setDetails] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [previous, setPrevious] = useState<number>()
  const filterButton = useRef<HTMLButtonElement>(null)
  const opener = useRef('[data-details]')
  const load = useMemo(() => saved ? savedForecasts(id) : forecastsFor(id), [id, saved])
  const { data, retry } = useRemote(load, 'forecasts')
  const loaded = useMemo(() => indexForecasts(data ?? []).institutions.get(id) ?? new Map<number, HourlyForecast>(), [data, id])
  const series = session?.source.series ?? loaded
  const current = series.get(target)
  const points = replayWindow(series, target, revealed)
  if (example === 'gap') {
    const gap = points[3]!
    points[3] = { ...gap, predicted: undefined, previous: undefined, observed: undefined }
  }
  const model = session?.source.xgbOnly ? 'XGBoost' : current?.lstmBytes === null ? 'XGBoost Fallback' : 'Fusion 50/50'
  const last = hours.at(-1)!
  const next = target + HOUR
  const playground = '#prediction-playground?institution=' + encodeURIComponent(id) + '&target=' + target
  const failed = !session && (example === 'error' || !!retry)
  const available = !!current && !failed

  function choose(nextSelection: Selection, from?: number) {
    setSelection(nextSelection)
    setPrevious(from)
    setRevealed(false)
    setFilters(false)
    setDetails(false)
    window.scrollTo(0, 0)
    filterButton.current?.focus({ preventScroll: true })
  }

  function toggleFilters() {
    setDetails(false)
    setFilters(!filters)
    filterButton.current?.focus()
    window.scrollTo(0, 0)
  }

  function showDetails() {
    opener.current = document.activeElement?.matches('[data-forecast-target]') ? '[data-forecast-target]' : '[data-details]'
    setDetails(true)
  }

  function closeDetails() {
    setDetails(false)
    requestAnimationFrame(() => {
      document.querySelector<HTMLButtonElement>(opener.current)?.focus()
    })
  }

  useEffect(() => {
    if (session) return
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.repeat
        || document.querySelector('dialog[open]')) return
      if (event.key === 'Escape') {
        if (details) closeDetails()
        else if (filters) { setFilters(false); filterButton.current?.focus() }
      }
      if (event.key.toLowerCase() !== 'f' || filters || details || !available || revealed) return
      if (event.target instanceof Element && event.target.closest('input,select,textarea,[contenteditable]')) return
      showDetails()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [filters, details, available, revealed, session])

  if (session) return <DynamicForecast session={session} exit={(openSetup) => {
    setSetup(openSetup)
    choose({id,target:target-Math.max(0,session.history.length-1)*HOUR})
    dispatch({type:'clear'})
  }} />

  if(query.has('setup') && requested && !linked) return <p role="alert">The selected institution or UTC target is unavailable in this source. <a className="underline" href="#traffic-forecast">Choose another target</a></p>
  const advance = () => {
    setRevealed(!revealed)
    window.scrollTo(0, 0)
  }
  return <>
    {header && createPortal(<button ref={filterButton} aria-expanded={filters} aria-controls="forecast-content"
      className="form-control min-w-20 cursor-pointer text-control md:min-w-24" onClick={toggleFilters}>
      {filters ? 'Close' : 'Filters'}
    </button>, header)}
    <div id="forecast-content" className="forecast grid min-w-0 grid-cols-1 gap-4 desktop:[&_.panel]:py-3">
      {saved && <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-highlight">
        Saved replay · Local dataset
        {<button className="cursor-pointer underline" onClick={reconnect}>Reconnect to service</button>}
      </div>}
      <section aria-label="Replay settings" className="panel flex flex-wrap items-center justify-between gap-2 border border-main/10 md:py-3">
        <div>
          <strong className="text-base">Institution {id}　/　{date(target)}</strong>
          <p className="mt-1 text-caption text-support">{time(target - 8*HOUR)}–{time(target)} CEST　·　{timeZone}</p>
        </div>
        <div role="group" aria-label="Display unit" className="flex gap-2">
          {(['GB','Mbps'] as const).map(u => <button key={u} aria-pressed={u === unit} onClick={() => setUnit(u)}
            className="form-control min-w-[4.5rem] cursor-pointer text-control aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">
            {u === 'GB' ? 'GB / hour' : u}
          </button>)}
        </div>
      </section>
      {available && !filters && !example && !revealed && !details &&
        <ReplayControls source={{ saved, catalogue: info, series }} institution={id} target={target}
          schedule={<AutomaticDialog autoOpen={setup} onOpened={() => setSetup(false)} id={id} target={target} last={last} saved={saved} catalogue={info} />} />}
      {filters ? <ReplayFilters selection={selection} institutions={institutions} hours={hours} choose={choose} />
        : failed ? <ReplayStatus retry={() => { if (retry) retry(); choose({id,target}) }} onAlternative={toggleFilters} />
        : !data ? <ReplayStatus />
        : !current ? <ReplayStatus missing={target} retry={() => { setUnit('GB'); choose(defaults) }} onAlternative={toggleFilters} />
        : details ? <Details row={current} target={target} unit={unit} model={model} onClose={closeDetails} playground={playground} />
        : <>
          <section aria-label="Forecast target" aria-live="polite"
            className="relative grid items-center gap-3 overflow-hidden rounded-panel border border-highlight/30 bg-selected p-5 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-prediction @min-[39rem]:grid-cols-[1.2fr_1fr_auto]">
            <span className="absolute top-3 right-4 text-highlight"><Icon name="traffic-forecast" /></span>
            <div>
              <p className="text-caption font-bold uppercase tracking-wide text-highlight">{revealed ? 'Observed outcome · Final' : 'Forecast target'}</p>
              <h2 className="my-2 text-display tabular-nums @min-[39rem]:text-[clamp(1.25rem,2.6cqw,2rem)]">{interval(target)}</h2>
              <p className="text-caption text-support">{utc(target)}–{utc(next)} UTC　·　1h ahead</p>
            </div>
            <div>
              <strong className="text-subtitle text-highlight">{model}</strong>
              <p className="mt-1 text-support">{example === 'gap' ? 'Example · Missing hour' : current.lstmBytes === null ? 'Incomplete 24h history' : '24/24 hours available'}</p>
            </div>
            {!session && <button className="button-primary justify-self-start px-6 @min-[39rem]:mt-4" onClick={advance}>
              {revealed ? 'Restart replay' : 'Advance 1 hour'}
            </button>}
          </section>
          <section aria-label="Forecast metrics" className="grid grid-cols-2 gap-3 @min-[36rem]:grid-cols-3">
            <Metric primary label="Forecast" unit={unit} bytes={current.predictedBytes}
              note={(current.predictedBytes > current.previousBytes ? '+' : '') + amount(current.predictedBytes-current.previousBytes,unit) + ' vs prior hour'} />
            <Metric label={revealed ? 'Observed' : 'Last observed'} unit={unit} bytes={revealed ? current.observedBytes : current.previousBytes}
              note={time(revealed ? target : target-HOUR) + '–' + time(revealed ? next : target)} />
            <Metric label={revealed ? 'Absolute error' : 'Baseline'} unit={unit}
              bytes={revealed ? Math.abs(current.predictedBytes-current.observedBytes) : current.previousBytes}
              note={revealed ? 'Forecast vs actual' : 'Previous hour'} />
          </section>
          <TrafficChart key={id + ':' + target + ':' + revealed + ':' + example} points={points} unit={unit} onDetails={showDetails}
            onNext={next <= last ? () => choose({id,target:next},target) : undefined} onFilters={toggleFilters} />
          {previous !== undefined && <button className="form-control cursor-pointer justify-self-start text-control" onClick={() => choose({id,target:previous})}>Previous hour</button>}
          <History points={points} unit={unit} />
        </>}
      <footer className="flex flex-wrap items-center justify-between gap-3 text-caption text-support">
        <span>CESNET-TimeSeries24　/　Historical replay</span>
        <div className="flex flex-wrap items-center gap-3">
          {available && <a className="inline-flex min-h-touch items-center text-control text-highlight hover:underline" href={playground}>Open in Playground</a>}

        </div>
      </footer>
    </div>
  </>
}
