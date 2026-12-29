import type { Prediction } from '../application/run'
import type { Factor } from '../application/explanation'

const labels: Record<string, string> = {
  lag1_to_mean24: 'Last hour / 24h mean', bytes_diff_1h: 'Change over the last hour',
  log_inst_median_bytes: 'Training median (log scale)', observed_hours_24h: 'Available hours',
  bytes_std_24h: '24h standard deviation', n_flows_lag_1h: 'Flows last hour',
  n_packets_lag_1h: 'Packets last hour', is_listed_holiday: 'Holiday', is_weekend: 'Weekend',
  dir_ratio_packets_lag_1h: 'Packet direction ratio', dir_ratio_bytes_lag_1h: 'Byte direction ratio',
  tcp_udp_ratio_bytes_lag_1h: 'TCP/UDP byte ratio', tcp_udp_ratio_packets_lag_1h: 'TCP/UDP packet ratio',
}

function describe(f: Factor) {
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

type Props = { result: Pick<Prediction, 'model' | 'bytes' | 'explanation' | 'sensitivity'>; value: (bytes: number) => string }

export function ExplanationPanel({ result, value }: Props) {
  const e = result.explanation
  const local = result.sensitivity
  const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + value(Math.abs(n))
  if (local) return <details className="mt-3 border-t border-highlight/30 pt-3">
    <summary className="cursor-pointer font-bold">What if traffic had been different?</summary>
    <p className="my-2 text-caption text-support">Each row replaces that hour alone with the average of available hours in the last day ({value(local.mean)}). Changes are relative to your forecast and do not add up.</p>
    {local.effects.slice(0, 5).map(r => <p key={r.lag} className="flex flex-wrap justify-between gap-1 py-1">
      {r.lag}h earlier <strong>{signed(r.change)}</strong>
    </p>)}
  </details>
  if (!e) return null
  const top = e.factors[0]!
  const max = Math.abs(top.contributionBytes) || 1
  const rows = e.factors.map(f => <li key={f.source + f.key} className="py-1.5">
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
