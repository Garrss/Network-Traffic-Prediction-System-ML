import { LoadingPanel, PageBoundary } from './PageState'
import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { BandwidthPage, PopulationSelector } from '@/features/bandwidth/presentation/BandwidthPage'
import type { Mode, Population, Report } from '@/features/bandwidth/domain/scenario'
import { DashboardLayout } from './DashboardLayout'
import { resolvePage } from './navigation'
import { ForecastPage } from '@/features/forecast/presentation/ForecastPage'
import { EvaluationPage } from '@/features/evaluation/presentation/EvaluationPage'
import type { Evaluation } from '@/features/evaluation/domain/evaluation'
import { getJson, Remote } from './Remote'

const PlaygroundPage = lazy(() => import('@/features/playground/presentation/PlaygroundPage'))
const loadBandwidth = (signal: AbortSignal) => getJson<Report>('/bandwidth/report', signal)
const loadEvaluation = (signal: AbortSignal) => getJson<Evaluation>('/evaluations/models', signal)

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const page = resolvePage(hash)
  const [population, setPopulation] = useState<Population>('shared')
  const [mode, setMode] = useState<Mode>(0.05)
  const [forecastSlot, setForecastSlot] = useState<HTMLDivElement | null>(null)
  const simulation = page.id === 'bandwidth-simulation'
  return (
    <DashboardLayout page={page} headerAction={page.id === 'traffic-forecast' ? <div ref={setForecastSlot} /> : simulation && mode !== 'matched' &&
      <PopulationSelector value={population} onChange={setPopulation} />}>
      <PageBoundary key={hash} title={page.title}>
        {page.id === 'traffic-forecast' ? (
          <ForecastPage header={forecastSlot} />
        ) : page.id === 'model-evaluation' ? (
          <Remote load={loadEvaluation} label="evaluation">{report => <EvaluationPage report={report} />}</Remote>
        ) : simulation ? (
          <Remote load={loadBandwidth} label="bandwidth report">{report =>
            <BandwidthPage report={report} population={population} mode={mode} onChange={setMode} />
          }</Remote>
        ) : (
          <Suspense fallback={<LoadingPanel label="Loading models…" />}><PlaygroundPage query={hash.split('?')[1]} /></Suspense>
        )}
      </PageBoundary>
    </DashboardLayout>
  )
}
