export const pages = [
  {
    id: 'traffic-forecast',
    title: 'Traffic Forecast',
    description: 'Forecast the next hour for one institution. GB shows hourly volume. Mbps shows the average rate over that hour.',
  },
  {
    id: 'model-evaluation',
    title: 'Model Evaluation',
    description: 'Compare six one-hour forecasts on the same targets. Fusion weights the LSTM ensemble and XGBoost equally.',
  },
  {
    id: 'bandwidth-simulation',
    title: 'Bandwidth Simulation',
    description: 'Compare hourly reservations for each institution. Congestion occurs when demand exceeds the reserved volume.',
  },
  {
    id: 'prediction-playground',
    title: 'Prediction Playground',
    description: 'Explore predictions using historical observations or a CSV file.',
  },
] as const

export type DashboardPage = (typeof pages)[number]

export function resolvePage(hash: string): DashboardPage {
  const [route] = hash.split('?')
  return pages.find(page => route === '#' + page.id) ?? pages[0]
}
