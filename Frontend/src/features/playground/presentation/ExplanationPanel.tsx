import type { Prediction } from '../application/run'
import { describesMethod, type Factor } from '../application/explanation'

const labels: Record<string, string> = {
  hour_sin: 'Hour of day (sine)', hour_cos: 'Hour of day (cosine)',
  weekday_sin: 'Day of week (sine)', weekday_cos: 'Day of week (cosine)',
  lag1_to_mean24: 'Last hour / 24h mean', bytes_diff_1h: 'Change over the last hour',
  log_inst_median_bytes: 'Training median (log scale)', observed_hours_24h: 'Available hours',
  bytes_std_24h: '24h standard deviation', n_flows_lag_1h: 'Flows last hour',
  n_packets_lag_1h: 'Packets last hour', is_listed_holiday: 'Holiday', is_weekend: 'Weekend',
  dir_ratio_packets_lag_1h: 'Packet direction ratio', dir_ratio_bytes_lag_1h: 'Byte direction ratio',
  tcp_udp_ratio_bytes_lag_1h: 'TCP/UDP byte ratio', tcp_udp_ratio_packets_lag_1h: 'TCP/UDP packet ratio',
}

export function describe(f: Factor) {
  const lag = /^bytes_lag_(\d+)h$/.exec(f.key)
  if (lag) return 'Traffic ' + lag[1] + 'h earlier'
  const mean = /^bytes_mean_(\d+)h$/.exec(f.key)
  return mean ? mean[1] + 'h mean traffic' : labels[f.key] ?? f.key.replaceAll('_', ' ')
}

function inputValue(f: Factor, value: (bytes: number) => string) {
  if (f.value === null) return 'missing'
  if (f.key.startsWith('bytes_')) return value(f.value)
  if (f.key.startsWith('is_')) return f.value ? 'yes' : 'no'
  return f.value.toLocaleString('en-GB', { maximumFractionDigits: 4 })
}

type EffectView = 'forecast' | 'calculation' | 'all'
type Props = { view?: EffectView; onView?: (view: EffectView) => void; unit?: string; effectValue?: (bytes: number) => string; result: Pick<Prediction, 'model' | 'bytes' | 'explanation' | 'sensitivity'>; value: (bytes: number) => string }

export function ExplanationPanel({ result, value, unit, effectValue, view, onView }: Props) {
  const e = result.explanation
  if (effectValue && unit && view && onView) return <Effects view={view} onView={onView} result={result} unit={unit} value={value} effectValue={effectValue} />
  if (!e?.factors.length) return null
  const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + value(Math.abs(n))
  const ranked = e.factors.slice().sort((a,b)=>Math.abs(b.contributionBytes)-Math.abs(a.contributionBytes))
  const top = ranked[0]!
  const max = Math.abs(top.contributionBytes) || 1
  const rows = ranked.map(f => <li key={f.source + f.key} className="py-1.5">
    <div className="flex flex-wrap justify-between gap-1 text-caption">
      <span>{describe(f)} · {f.source} · {inputValue(f, value)}</span>
      <strong className="tabular-nums">{signed(f.contributionBytes)}</strong>
    </div>
    <div aria-hidden="true" className="relative mt-1 h-1.5 rounded-full bg-main/10">
      <span className="absolute -top-0.5 left-1/2 h-2.5 w-px bg-main/50" />
      <span className={'absolute h-full rounded-full ' + (f.contributionBytes < 0 ? 'right-1/2 bg-main/70' : 'left-1/2 bg-prediction')}
        style={{ width: Math.abs(f.contributionBytes) / max * 50 + '%' }} />
    </div>
  </li>)
  const terms = [
    ['Previous hour', value(result.bytes - e.changeBytes)],
    ['Reference correction', signed(e.referenceCorrectionBytes)],
    ['All feature effects', signed(e.factors.reduce((sum, f) => sum + f.contributionBytes, 0))],
    ['Nonnegative floor', signed(e.floorAdjustmentBytes)],
    ['Numerical remainder', e.numericalErrorBytes.toFixed(2) + ' bytes'],
    ['Forecast', value(result.bytes)],
  ]
  return <section className="mt-3 border-t border-highlight/30 pt-3" aria-label="Forecast explanation">
    <h3 className="font-bold">Why this forecast?</h3>
    <p className="my-1 text-control">{signed(e.changeBytes)} from the previous hour</p>
    <p className="text-caption text-support">{e.xgbWeight * 100}% XGBoost · {e.lstmWeight * 100}% LSTM
      {result.model === 'XGBoost Fallback' && ' · Gaps in the last 24 hours prevent LSTM inference.'}</p>
    {top.contributionBytes !== 0 && <p className="mt-3 text-control">
      {describe(top)} had the largest effect. It {top.contributionBytes > 0 ? 'raised' : 'lowered'} the {top.source} estimate
      {' '}by {value(Math.abs(top.contributionBytes))} after weighting, before the zero floor.
    </p>}
    <p className="mt-3 text-caption text-support">Largest weighted effects · left lowers the estimate, right raises it.</p>
    <ul>{rows.slice(0, 5)}</ul>
    <details className="mt-2">
      <summary className="cursor-pointer text-control">How the numbers add up</summary>
      <dl className="my-2 text-caption">{terms.map(([key, amount]) =>
        <div key={key} className="flex flex-wrap justify-between gap-1 py-1"><dt>{key}</dt><dd>{amount}</dd></div>)}</dl>
      <div className="grid gap-2 text-caption text-support">
        {!!e.xgbWeight && <p>TreeSHAP compares the XGBoost correction with its expected value. Missing features follow learned tree branches.</p>}
        {e.lstmReferenceBytes !== null && <p>Integrated Gradients compares the LSTM correction with 24 identical hours at the daily mean ({value(e.lstmReferenceBytes)}).</p>}
        <p>Effects explain the model’s calculation before negative estimates are set to zero. They do not establish causes of network traffic.</p>
      </div>
      <details className="mt-2"><summary className="cursor-pointer text-caption">Remaining {rows.length - 5} effects</summary>
        <ul>{rows.slice(5)}</ul>
      </details>
    </details>
  </section>
}

type Effect = { label: string; detail: string; amount: number }

function Effects({ result, unit, value, effectValue, view, onView }: Required<Props>) {
  const e = result.explanation
  const local = result.sensitivity
  const rows: Effect[] = local ? local.effects.map(row => ({
    label: row.lag + 'h earlier', detail: 'Replaced with ' + value(local.mean), amount: row.change,
  })) : (e?.factors ?? []).map(f => ({
    label: describe(f), detail: f.source + ' · ' + inputValue(f, value), amount: f.contributionBytes,
  })).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  const top = rows[0]
  if (!top) return <p role="alert" className="panel">No valid explanation is available for this forecast.</p>
  const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + effectValue(Math.abs(n))
  const max = Math.abs(top.amount) || 1
  const bars = rows.map(({ label, detail, amount }, i) => <li key={i}
    className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-2 @min-[37rem]:grid-cols-[minmax(10rem,1fr)_2.4fr_minmax(5.5rem,auto)]">
    <div className="min-w-0 wrap-anywhere">
      <strong>{label}</strong>
      <p className="text-caption text-support">{detail}</p>
    </div>
    <div aria-hidden="true" className="relative col-span-2 row-start-2 h-1.5 rounded-full bg-main/10 @min-[37rem]:col-span-1 @min-[37rem]:row-auto">
      <span className="absolute -top-1 left-1/2 h-3.5 w-px bg-main/50" />
      <span className={'absolute h-full rounded-full ' + (amount < 0 ? 'right-1/2 bg-main/75' : 'left-1/2 bg-prediction')}
        style={{ width: Math.abs(amount) / max * 50 + '%' }} />
    </div>
    <strong className={'text-right tabular-nums ' + (amount > 0 ? 'text-highlight' : '')}>{signed(amount)}</strong>
  </li>)
  const terms = e && [
    ['Previous hour', value(result.bytes - e.changeBytes)],
    ['Reference correction', signed(e.referenceCorrectionBytes) + ' ' + unit],
    ['All feature effects', signed(e.factors.reduce((sum, f) => sum + f.contributionBytes, 0)) + ' ' + unit],
    ['Nonnegative floor', signed(e.floorAdjustmentBytes) + ' ' + unit],
    ['Numerical remainder', e.numericalErrorBytes.toFixed(2) + ' bytes'],
    ['Forecast', value(result.bytes)],
  ]
  if (view === 'calculation' && terms) return <section className="panel min-w-0 border border-main/10">
    <h3 className="text-subtitle">How the numbers add up</h3>
    <p className="my-3 text-support">{e && describesMethod(e)} Totals use unrounded values. The floor keeps the forecast at or above zero.</p>
    <dl className="mb-4 divide-y divide-main/10">{terms.map(([label, number]) =>
      <div className="flex flex-wrap justify-between gap-2 py-2" key={label}>
        <dt className="text-support">{label}</dt><dd className="font-bold tabular-nums">{number}</dd>
      </div>)}</dl>
    <button className="form-control w-full cursor-pointer text-control" onClick={() => onView('all')}>Inspect all {bars.length} effects</button>
  </section>
  return <section className="panel @container min-w-0 border border-main/10 wrap-anywhere">
    <h3 className="text-[1.375rem] font-bold leading-tight">{view === 'all' ? 'All ' + bars.length + (local ? ' sensitivity tests' : ' weighted effects') : local ? 'What if traffic changed?' : 'Why this forecast?'}</h3>
    <p className="mt-3 text-support">{local
      ? 'CSV sensitivity · Each test replaces one observation with the daily mean. The changes are separate and cannot be added together.'
      : top.amount === 0 ? 'All weighted feature effects are zero.'
      : top.label + ' had the largest weighted effect. It ' + (top.amount < 0 ? 'lowered' : 'raised') + ' the estimate by ' + effectValue(Math.abs(top.amount)) + ' ' + unit + ' before the zero floor.'}</p>
    <div className="mt-4 flex flex-wrap justify-between gap-1 text-caption text-support">
      <span>← Lower　/　Higher →</span><span>{local ? 'Change' : 'Effect'} · {unit}</span>
    </div>
    <ul className="my-2">{view === 'all' ? bars : bars.slice(0,5)}</ul>
    {view === 'forecast' && (local || result.model === 'Fusion 50/50') &&
      <button className="form-control w-full cursor-pointer text-control" onClick={() => onView(local ? 'all' : 'calculation')}>
        {local ? 'Inspect all sensitivity tests' : 'How the numbers add up'}
      </button>}
    {view === 'forecast' && !local && result.model !== 'Fusion 50/50' &&
      <button className="min-h-touch cursor-pointer text-control text-highlight" onClick={() => onView('calculation')}>How the numbers add up</button>}
  </section>
}
