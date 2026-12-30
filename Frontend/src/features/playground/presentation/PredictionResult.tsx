import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/app/Icon'
import { convert, date } from '@/features/forecast/application/replay'
import { validate, type Input } from '../application/input'
import type { Prediction } from '../application/run'
import { ExplanationPanel } from './ExplanationPanel'

export type Unit = 'MB' | 'GB' | 'Mbps'
type Props = {
  unit: Unit
  input: Input
  result: Prediction
  actual?: number
  csv: boolean
  onNew: () => void
}

export function PredictionResult({ unit, input, result, actual, csv, onNew }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [reveal, setReveal] = useState(false)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [])

  const check = validate(input, csv ? 'csv' : 'historical')
  const previous = check.previous![1]!
  const change = result.bytes - previous
  const amount = (n: number, extra = false) => unit === 'MB'
    ? (n / 1e6).toFixed(extra ? 4 : 3)
    : convert(n, unit).toFixed(extra ? 7 : 6)
  const value = (n: number) => amount(n) + ' ' + unit
  const observed = !csv && reveal && actual !== undefined ? actual : undefined
  const metrics = [
    ['Forecast', amount(result.bytes)],
    ['Previous hour', amount(previous)],
    ['Actual', observed !== undefined ? amount(observed) : csv ? 'Unavailable' : 'Hidden'],
    ['Absolute error', observed !== undefined ? amount(Math.abs(result.bytes - observed)) : '—'],
  ] as const
  const e = result.explanation
  const tree = e?.xgbWeight ?? (result.model === 'Fusion 50/50' ? .5 : result.model === 'LSTM ensemble' ? 0 : 1)
  const components = [['XGBoost', result.xgb, tree], ['LSTM', result.lstm, 1 - tree]] as const
  const stamp = new Date(input.target)
  const utcDate = stamp.toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' })
  const local = stamp.toLocaleTimeString('en-GB', { timeZone: 'Europe/Prague', timeZoneName: 'short', hour: '2-digit', minute: '2-digit' })

  return <>
    <h2 id="prediction-result" className="sr-only" ref={heading} tabIndex={-1}>Prediction result</h2>
    <section aria-label="Prediction summary" className="panel flex flex-wrap items-center gap-x-8 gap-y-3 border border-main/10">
      <div className="mr-auto min-w-0">
        <h3 className="text-subtitle wrap-anywhere">Institution {input.id} <span className="mx-1 text-support">/</span> {utcDate}</h3>
        <p className="mt-1 text-support">{stamp.toISOString().slice(11,16)} UTC · {date(input.target) !== utcDate && date(input.target)} {local}</p>
      </div>
      <div>
        <strong className="text-highlight">{result.model}</strong>
        <p className="mt-1 text-support">{check.count} of 24 hours</p>
      </div>
      <button className="form-control cursor-pointer text-control max-sm:w-full" onClick={onNew}>New prediction</button>
    </section>
    <dl className="grid grid-cols-1 gap-3 @min-[19rem]:grid-cols-2 @min-[45rem]:grid-cols-4" aria-live="polite">
      {metrics.map(([label, number], i) =>
        <div key={label} className="metric-card p-inset desktop:py-4" data-primary={i === 0}>
          <dt className="flex items-center justify-between gap-1 text-caption text-support">
            {label}{i < 2 || observed !== undefined ? ' · ' + unit : ''}
            <Icon name="traffic-forecast" />
          </dt>
          <dd className={'mt-2 text-metric wrap-anywhere ' + (i === 0 ? 'text-highlight' : '')}>{number}</dd>
        </div>)}
    </dl>
    <div className="grid min-w-0 items-start gap-4 @min-[50rem]:grid-cols-[minmax(0,2.45fr)_minmax(18rem,1fr)]">
      <ExplanationPanel result={result} value={value} effectValue={n => amount(n,true)} unit={unit} />
      <section className="panel min-w-0 border border-main/10 wrap-anywhere">
        <h3 className="text-subtitle">Model breakdown</h3>
        <p className="mt-2 text-control text-highlight">{change > 0 ? '+' : ''}{amount(change,true)} {unit} vs previous hour</p>
        {components.map(([label, bytes, weight]) => <div className="mt-5" key={label}>
          <div className="flex flex-wrap justify-between gap-1 text-caption">
            <span className="text-support">{label} · {weight * 100}%</span>
            <strong className="tabular-nums">{bytes === null ? 'Unavailable' : value(bytes)}</strong>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-main/10" aria-hidden="true">
            <div className={'h-full rounded-full ' + (label === 'XGBoost' ? 'bg-prediction' : 'bg-main/80')} style={{ width: weight * 100 + '%' }} />
          </div>
        </div>)}
        <div className="my-5 space-y-2 text-support">
          {result.model === 'XGBoost Fallback' && <p>Gaps in the last 24 hours prevent LSTM inference. XGBoost supplies the full forecast.</p>}
          {tree > 0 && !Number.isFinite(check.weekly) && <p>The weekly value was missing. XGBoost used its trained default.</p>}
          {e && <>
            {tree > 0 && <p>TreeSHAP compares the tree correction with its expected value.</p>}
            {e.lstmReferenceBytes !== null && <p>Integrated Gradients uses a constant 24-hour input of {value(e.lstmReferenceBytes)} per hour.</p>}
            <p>These effects describe the calculation, not the cause of traffic.</p>
          </>}
          {csv && <p>This file ends before the forecast hour. Actual traffic and absolute error are unavailable.</p>}
        </div>
        {!csv && actual !== undefined && <button className="button-primary w-full" aria-pressed={reveal} onClick={() => setReveal(!reveal)}>
          {reveal ? 'Hide actual' : 'Reveal actual'}
        </button>}
      </section>
    </div>
  </>
}
