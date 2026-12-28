import { LoadingPanel, PageBoundary } from './PageState'
import { lazy, Suspense, useState, useSyncExternalStore } from 'react'
import { BandwidthPage, PopulationSelector } from '@/features/bandwidth/presentation/BandwidthPage'
import type { Mode, Population } from '@/features/bandwidth/domain/scenario'
import bandwidth from '@/features/bandwidth/infrastructure/report.json'
import { DashboardLayout } from './DashboardLayout'
import { resolvePage } from './navigation'
import { createListForecasts } from '@/features/forecast/application/listForecasts'
import { replayRepository } from '@/features/forecast/infrastructure/replayRepository'
import { ForecastPage } from '@/features/forecast/presentation/ForecastPage'
import { EvaluationPage } from '@/features/evaluation/presentation/EvaluationPage'
import evaluation from '@/features/evaluation/infrastructure/report.json'

const PlaygroundPage = lazy(() => import('@/features/playground/presentation/PlaygroundPage'))
const listForecasts = createListForecasts(replayRepository)

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function App() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  const page = resolvePage(hash)
  const [population, setPopulation] = useState<Population>('shared')
  const [mode, setMode] = useState<Mode>(0.05)
  const simulation = page.id === 'bandwidth-simulation'
  return (
    <DashboardLayout page={page} headerAction={simulation && mode !== 'matched' &&
      <PopulationSelector value={population} onChange={setPopulation} />}>
      <PageBoundary key={hash} title={page.title}>
        {page.id === 'traffic-forecast' ? (
          <ForecastPage listForecasts={listForecasts} />
        ) : page.id === 'model-evaluation' ? (
          <EvaluationPage report={evaluation} />
        ) : simulation ? (
          <BandwidthPage report={bandwidth} population={population} mode={mode} onChange={setMode} />
        ) : (
          <Suspense fallback={<LoadingPanel label="Loading models…" />}><PlaygroundPage query={hash.split('?')[1]} /></Suspense>
        )}
      </PageBoundary>
    </DashboardLayout>
  )
}
