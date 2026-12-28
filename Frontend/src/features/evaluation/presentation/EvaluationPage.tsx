import { PageNotice } from '@/app/PageState'
import { MetricRow } from '@/app/MetricRow'
import { compare } from '../application/compare'
import type { Evaluation, Interval, Population, Score } from '../domain/evaluation'
import { MetricDefinitions } from './MetricDefinitions'

const names: Record<string, string> = {
  fusion_50_50: 'Fusion 50/50',
  fusion_50_50_fallback_xgb: 'Fusion + fallback',
  lstm_ensemble: 'LSTM ensemble',
  gru_ensemble: 'GRU ensemble',
  xgb_temporal_context_scene_residual: 'XGBoost residual',
  previous_busy_else_fusion: 'Busy-hour hybrid',
  previous_hour: 'Previous hour (Persistence)',
}
const shortNames: Record<string, string> = {
  previous_hour: 'Previous hour',
  xgb_temporal_context_scene_residual: 'XGBoost',
  lstm_ensemble: 'LSTM',
}
const nameOf = (id: string, short = false) => (short && shortNames[id]) || names[id] || id
const count = (n: number) => Math.round(n).toLocaleString('en-US')
const decimal = (n: number) => n.toFixed(5)
const percent = (n: number) => n.toFixed(2) + '%'
const signed = (n: number, format: (value: number) => string) => (n > 0 ? '+' : '') + format(n)
const highlight = 'rounded-md border border-highlight/25 bg-selected text-highlight'

function ComparisonCard({ data, busy = false }: { data: Population; busy?: boolean }) {
  const result = compare(data)
  const winner = busy ? result.busy : result.accuracy
  const key = busy ? 'shortfall' : 'mae'
  const format = busy ? count : decimal
  const rows = [result.accuracy, result.baseline]
  const scale = Math.max(...rows.map(row => row[key])) * 1.12
  return (
    <section className="panel border border-main/10 md:px-5 desktop:min-h-[216px]">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-subtitle">{busy ? 'Busy-hour shortfall' : 'Overall accuracy'}</h2>
        <span className="text-caption text-support">{count(busy ? data.busy : data.targets)} targets</span>
      </div>
      <div className="my-2 flex flex-wrap items-center gap-3">
        <strong className="text-metric">{nameOf(winner.model, true)}</strong>
        <span className={highlight + ' px-3 py-1 text-control'}>{busy ? 'Lowest shortfall' : 'Lowest MAE'}</span>
      </div>
      <p className="text-support">{busy
        ? count(result.difference) + ' GB less forecast shortfall than Fusion during busy hours.'
        : percent(result.improvement) + ' lower MAE than the previous-hour baseline.'}</p>
      <div className="mt-4 grid gap-4 desktop:mt-6 desktop:gap-6">
        {rows.map(row => (
          <div key={row.model} className={`grid grid-cols-[6.5rem_1fr_6rem] items-center gap-2 text-caption xl:grid-cols-[120px_1fr_116px] xl:text-body ${row === winner ? 'text-highlight' : ''}`}>
            <span className="font-bold">{nameOf(row.model, true)}</span>
            <div className="h-2.5 rounded-full bg-main/10" aria-hidden="true">
              <div className={`h-full rounded-full ${row === winner ? 'bg-action' : 'bg-support'}`} style={{ width: (row[key] / scale * 100) + '%' }} />
            </div>
            <span className="text-right font-mono">{format(row[key])} GB</span>
          </div>
        ))}
      </div>
    </section>
  )
}

const columns = [
  ['mae', 'MAE (GB)', decimal],
  ['rmse', 'RMSE (GB)', decimal],
  ['wape', 'WAPE', percent],
  ['bias', 'Bias', (n: number) => signed(n, percent)],
  ['busyBias', 'Busy-hour bias', (n: number) => signed(n, percent)],
  ['shortfall', 'Busy shortfall (GB)', count],
] as const

function best(row: Score, key: string, result: ReturnType<typeof compare>) {
  return (key === 'mae' && row === result.accuracy) || (key === 'shortfall' && row === result.busy)
}

function ForecastComparison({ data }: { data: Population }) {
  const result = compare(data)
  return (
    <section className="panel border border-main/10 py-2">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h2 className="text-subtitle">Forecast comparison</h2>
        <p className="text-caption text-support xl:ml-auto">Sorted by MAE / Highlights show the lowest MAE and busy-hour shortfall</p>
        <MetricDefinitions />
      </div>
      <table className="w-full text-right max-md:hidden">
        <caption className="sr-only">Shared test scores, sorted by mean absolute error</caption>
        <thead className="bg-input text-caption text-support">
          <tr><th className="p-2 text-left">Forecast</th>
            {columns.map(([key, title]) => <th className="px-2" key={key}>{title}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-main/10">
          {result.ranked.map(row => (
            <tr key={row.model} className="hover:bg-main/5">
              <th scope="row" className="px-2 py-[7px] text-left">{nameOf(row.model)}</th>
              {columns.map(([key, , format]) => (
                <td key={key} className="font-mono">
                  <span className={`inline-block px-2 py-1 ${best(row, key, result) ? highlight : ''}`}>{format(row[key])}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="divide-y divide-main/15 md:hidden">
        {result.ranked.map(row => (
          <details key={row.model} className="py-1">
            <summary className="min-h-touch cursor-pointer py-3 font-bold list-item">
              {nameOf(row.model, true)} <span className="block min-[460px]:float-right font-mono text-caption text-support">MAE {decimal(row.mae)} GB</span>
            </summary>
            <dl className="pb-2">
              {columns.map(([key, title, format]) => (
                <div key={key} className={`flex justify-between p-1 ${best(row, key, result) ? highlight : ''}`}>
                  <dt>{title}</dt><dd className="font-mono">{format(row[key])}</dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
      </div>
    </section>
  )
}

function Operational({ report }: { report: Evaluation }) {
  const data = report.operational
  const result = compare(data)
  return (
    <section className="panel min-w-0 border border-main/10 py-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-subtitle">Operational Test</h2>
        <span className="text-caption text-support">{data.institutions} institutions · {count(data.busy)} busy hours</span>
      </div>
      <p className="mt-1 text-support">{count(data.targets)} targets · {count(report.fallbacks)} XGBoost fallbacks for incomplete 24 h histories.</p>
      <div className="@container mt-2" role="region" aria-label="Operational scores">
        <div className="grid gap-2 @min-[26rem]:hidden">
          {result.ranked.map(row => (
            <MetricRow key={row.model} title={nameOf(row.model, true)} primary={row === result.accuracy}
              fields={[['MAE', decimal(row.mae)], ['RMSE', decimal(row.rmse)], ['Busy bias', percent(row.busyBias)], ['Shortfall', count(row.shortfall)]]} />
          ))}
        </div>
        <table className="hidden w-full @min-[26rem]:table text-left text-caption tabular-nums">
          <thead className="text-support"><tr>
            {['Forecast', 'MAE', 'RMSE', 'Busy bias', 'Shortfall'].map(title => <th className="py-1" key={title}>{title}</th>)}
          </tr></thead>
          <tbody>
            {result.ranked.map(row => (
              <tr key={row.model} className="border-t border-main/10">
                <th className={`py-1 ${row === result.accuracy ? 'text-highlight' : ''}`} scope="row">{nameOf(row.model, true)}</th>
                <td className={row === result.accuracy ? 'font-bold text-highlight' : ''}>{decimal(row.mae)}</td>
                <td>{decimal(row.rmse)}</td><td>{percent(row.busyBias)}</td>
                <td className={row === result.busy ? 'text-highlight' : ''}>{count(row.shortfall)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-caption text-support">MAE and RMSE in GB per target · Busy-hour shortfall in GB</p>
    </section>
  )
}

function Difference({ value, format }: { value: Interval; format: (n: number) => string }) {
  return (
    <div className="py-1 tabular-nums">
      <strong className={value.delta > 0 ? 'text-highlight' : ''}>{signed(value.delta, format)}</strong>
      <div className="text-caption text-support">[{signed(value.low, format)}, {signed(value.high, format)}]</div>
    </div>
  )
}

function PairedIntervals({ report }: { report: Evaluation }) {
  return (
    <section className="panel min-w-0 border border-main/10 py-3">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="text-subtitle">Shared Test</h2>
        <span className="text-caption text-highlight">Paired 95% intervals · {report.days} days</span>
      </div>
      <p className="mt-1 text-support">Fusion minus reference / Negative values favor Fusion</p>
      <div className="@container mt-2" role="region" aria-label="Paired intervals">
        <div className="grid gap-2 @min-[26rem]:hidden">
          {report.intervals.map(pair => (
            <MetricRow key={pair.reference} title={nameOf(pair.reference, true)} fields={[
              ['Δ MAE (GB)', <Difference value={pair.mae} format={decimal} />],
              ['Δ Busy shortfall (GB)', <Difference value={pair.shortfall} format={count} />],
            ]} />
          ))}
        </div>
        <table className="hidden w-full @min-[26rem]:table text-left">
          <thead className="text-caption text-support">
            <tr><th className="py-1">Reference</th><th>Δ MAE (GB)</th><th>Δ Busy shortfall (GB)</th></tr>
          </thead>
          <tbody>
            {report.intervals.map(pair => (
              <tr key={pair.reference} className="border-t border-main/10">
                <th scope="row">{nameOf(pair.reference, true)}</th>
                <td><Difference value={pair.mae} format={decimal} /></td>
                <td><Difference value={pair.shortfall} format={count} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function EvaluationPage({ report }: { report: Evaluation }) {
  const { shared, cpu } = report
  if (!shared.scores.length || !report.operational.scores.length || !report.intervals.length) {
    return <PageNotice title="Evaluation data unavailable">The evaluation report is incomplete. Scores cannot be compared yet.</PageNotice>
  }
  return (
    <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)]">
      <section className="panel flex flex-wrap items-center gap-x-8 gap-y-1 py-3">
        <strong className="text-highlight">Shared test</strong>
        <span>{count(shared.targets)} institution-hours across {shared.institutions} institutions · Same targets for all six forecasts</span>
        <span className="text-support xl:ml-auto">3 Jun – 14 Jul 2024 / Europe/Prague</span>
      </section>
      <div className="grid grid-cols-1 gap-[var(--panel-gap)] md:grid-cols-2">
        <ComparisonCard data={shared} />
        <ComparisonCard data={shared} busy />
      </div>
      <ForecastComparison data={shared} />
      <div className="grid grid-cols-1 gap-[var(--panel-gap)] @min-[57rem]:grid-cols-2">
        <Operational report={report} />
        <PairedIntervals report={report} />
      </div>
      <footer className="space-y-1 px-2 text-caption text-support">
        <p><strong className="mr-5 text-highlight">CPU replay</strong>
          {cpu.threads} threads · {count(cpu.batches)} batches · Median {cpu.median.toFixed(2)} ms · P95 {cpu.p95.toFixed(2)} ms · Load and verify once {cpu.load.toFixed(2)} ms · Excludes network and device time
        </p>
        <p>Busy hours use each institution’s training P95. Shortfall sums demand above the raw forecast before reservation margins.</p>
      </footer>
    </div>
  )
}
