import { MetricRow } from '@/app/MetricRow'
import type { Policy, Scenario } from '../domain/scenario'
import { gb, name, rate, setting } from './format'

export function PolicyTable({ scenario, onSelect }: { scenario: Scenario; onSelect?: (row: Policy) => void }) {
  return (
    <div className="@container" role="region" aria-label="Policy results">
      <div className="grid gap-2 @min-[36rem]:grid-cols-2 @min-[50rem]:hidden">
        <p className="col-span-full text-caption text-support">Volumes in GB</p>
        {scenario.rows.map(row => (
          <MetricRow key={row.policy} primary={row.policy === 'fusion'}
            title={onSelect
              ? <button className="min-h-touch cursor-pointer text-left hover:underline" onClick={() => onSelect(row)}>{name(row.policy, true)}</button>
              : name(row.policy, true)}
            status={row.rate <= scenario.limit ? 'Within limit' : 'Limit exceeded'}
            fields={[
              ['Overall', rate(row.rate)], ['Busy rate', rate(row.busyRate)], ['Reserved', gb(row.reserved)],
              ['Waste', gb(row.waste)], ['Shortfall', gb(row.shortfall)], ['Busy shortfall', gb(row.busyShortfall)],
            ]} />
        ))}
      </div>
      <table className="hidden w-full @min-[50rem]:table text-right text-caption">
        <caption className="sr-only">{scenario.population} test · {scenario.limit * 100}% congestion limit</caption>
        <thead className="bg-input text-support">
          <tr>{['Policy', 'Overall rate', 'Busy-hour rate', 'Reserved (GB)', 'Waste (GB)', 'Shortfall (GB)', 'Overall status'].map(label =>
            <th key={label} className="px-2 py-1.5 first:text-left">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-main/10">
          {scenario.rows.map(row => (
            <tr key={row.policy} className={row.policy === 'fusion' ? 'border-l-4 border-l-action bg-selected text-highlight' : ''}>
              <th scope="row" className="px-2 text-left">{onSelect
                ? <button className="min-h-touch cursor-pointer text-left hover:underline md:min-h-[29px]" onClick={() => onSelect(row)}>{name(row.policy, true)}</button>
                : name(row.policy, true)}</th>
              {[rate(row.rate), rate(row.busyRate), gb(row.reserved), gb(row.waste), gb(row.shortfall)].map((value, i) =>
                <td key={i} className="px-2 py-1.5 font-mono">{value}</td>)}
              <td className="px-2 font-bold">{row.rate <= scenario.limit ? 'Within limit' : 'Limit exceeded'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const descriptions: Record<string, string> = {
  fusion: 'Equal weights for LSTM and XGBoost. Operational Test uses XGBoost when recurrent history is incomplete.',
  fusion_floor: 'Fusion with a minimum based on the previous hour when that hour was busy.',
  hybrid: 'Uses the previous observation after a busy hour and Fusion otherwise.',
  xgboost: 'Tree-based residual forecast using the previous hour as a baseline.',
  lstm: 'Ensemble of recurrent forecasts using 24 consecutive hours.',
  persistence: 'Uses the previous hour’s observed volume as the forecast.',
  static: 'Fixed reservation based on the institution’s historical training volume.',
}

export function PolicyInfo({ rows }: { rows: Policy[] }) {
  return <dl className="divide-y divide-main/15">
    {rows.map(row => (
      <div key={row.policy} className="grid gap-1 py-3 sm:grid-cols-[9rem_1fr]">
        <dt className="font-bold text-highlight">{name(row.policy)}</dt>
        <dd>{descriptions[row.policy]}
          <p className="mt-1 text-caption text-support">{setting(row)}{row.gamma > 0 && ' · Floor factor ' + row.gamma}</p>
        </dd>
      </div>
    ))}
  </dl>
}
