import { SessionMetrics } from '@/features/evaluation/presentation/SessionMetrics'
import { DynamicReservation } from '@/features/bandwidth/presentation/DynamicReservation'
import { useSession } from '@/features/automation/presentation/SessionProvider'
import { LoadingPanel, PageBoundary } from './PageState'
import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { BandwidthPage } from '@/features/bandwidth/presentation/BandwidthPage'
import type { Mode, Population, Report } from '@/features/bandwidth/domain/scenario'
import { DashboardLayout } from './DashboardLayout'
import { resolvePage } from './navigation'
import { DynamicForecast } from '@/features/forecast/presentation/DynamicForecast'
import { ServerSessionBar } from '@/features/forecast/presentation/AutomaticDialog'
import { ForecastPage } from '@/features/forecast/presentation/ForecastPage'
import { EvaluationPage } from '@/features/evaluation/presentation/EvaluationPage'
import { getJson, useRemote } from './Remote'

const PlaygroundPage = lazy(() => import('@/features/playground/presentation/PlaygroundPage'))
const loadBandwidth = (signal: AbortSignal) => getJson<Report>('/bandwidth/report', signal)

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const { session,dispatch,server } = useSession()
  const hasSession=Boolean(session || server.ref)
  const page = resolvePage(hash)
  const [interactive,setInteractive] = useState(false)
  const [population, setPopulation] = useState<Population>('shared')
  const [mode, setMode] = useState<Mode>(0.05)
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null)
  const simulation = page.id === 'bandwidth-simulation'
  return (
    <DashboardLayout page={page} beforeTitle={simulation && (
      <div role="group" aria-label="Bandwidth views" className="mb-4 flex flex-wrap gap-2">
        {['Policy Analysis','Interactive Simulation'].map((label,i)=>
          <button key={label} className="form-control cursor-pointer text-control aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight max-md:flex-1 md:px-8"
            aria-pressed={interactive===Boolean(i)} onClick={()=>setInteractive(Boolean(i))}>{label}</button>)}
        {!!session?.history.length && <a className="button-secondary" href="#traffic-forecast?reservation">Bandwidth reservation</a>}
      </div>
    )} headerAction={page.id !== 'prediction-playground' && <div className={simulation?'max-md:w-full':undefined} ref={setHeaderSlot} />}>
      <ServerSessionBar/>
      <PageBoundary key={hash} title={page.title}>
        {hash==='#traffic-forecast?reservation' && session?.history.length ? (
          <DynamicReservation session={session}/>
        ) : page.id==='traffic-forecast' && session?.source.csv ? (
          <DynamicForecast session={session} exit={()=>{dispatch({type:'clear'});window.location.hash='prediction-playground'}}/>
        ) : page.id === 'traffic-forecast' ? (
          <ForecastPage header={headerSlot} />
        ) : page.id === 'model-evaluation' ? (
          hasSession && hash!=='#model-evaluation?report' ? <>
            <SessionMetrics/>
            <a className="button-secondary self-start" href="#model-evaluation?report">Open research report</a>
          </> : <>
            {hasSession && <a className="button-secondary self-start" href="#model-evaluation">Session evaluation</a>}
            <EvaluationPage header={headerSlot} />
          </>
        ) : simulation ? (
          <Bandwidth header={headerSlot} interactive={interactive} population={population} onPopulation={setPopulation} mode={mode} onChange={setMode} />
        ) : (
          <Suspense fallback={<LoadingPanel label="Loading models…" />}><PlaygroundPage query={hash.split('?')[1]} /></Suspense>
        )}
      </PageBoundary>
    </DashboardLayout>
  )
}

function Bandwidth(props: Omit<Parameters<typeof BandwidthPage>[0],'report'>) {
  const {data,retry,status} = useRemote(loadBandwidth,'bandwidth report')
  const [saved,setSaved] = useState<Report>()
  if (!data && !saved) return <>{status}{retry && <button className="button-secondary self-start"
    onClick={async()=>setSaved((await import('@/features/bandwidth/infrastructure/report.json')).default)}>Open saved report</button>}</>
  return <>
    {saved && <p className="text-caption text-highlight">Local policy report · Use Examples for offline playback.
      <button className="ml-3 cursor-pointer underline" onClick={()=>{setSaved(undefined);retry?.()}}>Reconnect</button></p>}
    <BandwidthPage {...props} report={data ?? saved!} />
  </>
}
