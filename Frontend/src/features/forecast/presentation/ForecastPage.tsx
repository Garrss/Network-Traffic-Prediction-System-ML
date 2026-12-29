import { AutomaticDialog } from './AutomaticDialog'
import { Remote, useRemote } from '@/app/Remote'
import { forecastsFor, loadCatalogue, type Catalogue } from '../infrastructure/replayRepository'
import { MetricRow } from '@/app/MetricRow'
import { useEffect, useMemo, useRef, useState } from 'react'
import { amount, date, HOUR, indexForecasts, interval, replayWindow, time, timeZone, type Point, type Unit } from '../application/replay'
import { TrafficChart } from './TrafficChart'

const initial = Date.parse('2024-07-10T14:00:00+02:00')
const fallback = Date.parse('2024-06-03T14:00:00+02:00')

export function ForecastPage() {
  return <Remote load={loadCatalogue} label="forecast catalogue">{info => <Replay info={info} />}</Remote>
}

function Replay({ info }: { info: Catalogue }) {
  const institutions = useMemo(() => info.institutions.map(String).reverse(), [info])
  const days = useMemo(() => {
    const result = new Map<string, Set<number>>()
    for (const hour of info.hours) {
      const ms = Date.parse(hour)
      const key = date(ms)
      if (!result.has(key)) result.set(key, new Set())
      result.get(key)!.add(ms)
    }
    return result
  }, [info])
  const defaultId = institutions.includes('241') ? '241' : institutions[0]!
  const defaultTarget = days.get(date(initial))?.has(initial) ? initial : Date.parse(info.hours[0]!)
  const [id, setId] = useState(defaultId)
  const [target, setTarget] = useState(defaultTarget)
  const load = useMemo(() => forecastsFor(id), [id])
  const { data, status } = useRemote(load, 'forecasts')
  const [unit, setUnit] = useState<Unit>('GB')
  const details = useRef<HTMLDialogElement>(null)
  const series = useMemo(() => indexForecasts(data ?? []).institutions.get(id) ?? new Map(), [data, id])
  const current = series.get(target)
  const points = replayWindow(series, target)
  const day = date(target)
  const model = current?.lstmBytes === null ? 'XGBoost' : 'Fusion'
  const value = (bytes: number) => amount(bytes, unit) + ' ' + unit
  const example = model === 'Fusion' ? ['8', fallback] as const : ['241', initial] as const

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.key.toLowerCase() !== 'f') return
      if (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable],dialog')) return
      if (details.current && !document.querySelector('dialog[open]')) details.current.showModal()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  function reset() {
    setId(defaultId)
    setTarget(defaultTarget)
    setUnit('GB')
  }

  return (
    <>
      <section className="panel flex flex-wrap items-end border border-main/10 gap-3 py-2 desktop:py-3" aria-label="Forecast filters">
        <label className="grid w-full gap-1 text-caption text-support sm:w-52">Institution
          <select className="form-control" value={id} onChange={e => setId(e.target.value)}>
            {institutions.map(key =>
              <option value={key} key={key}>Institution {key}</option>)}
          </select>
        </label>
        <fieldset className="min-w-0 max-sm:w-full">
          <legend className="mb-1 text-caption text-support">Replay window</legend>
          <div className="flex max-[360px]:flex-col max-[360px]:gap-2">
            <select aria-label="Replay date" className="form-control min-w-0 flex-1 min-[360px]:rounded-r-none" value={day}
              onChange={e => {
                const options = [...days.get(e.target.value)!]
                setTarget(options.find(ms => time(ms) === time(target)) ?? options[0]!)
              }}>
              {[...days.keys()].map(d => <option key={d}>{d}</option>)}
            </select>
            <select aria-label="Replay window" value={target} className="form-control min-w-0 flex-1 min-[360px]:rounded-l-none min-[360px]:border-l-0"
              onChange={e => setTarget(Number(e.target.value))}>
              {[...days.get(day)!].map(ms => (
                <option key={ms} value={ms}>{time(ms - 8 * HOUR)}–{time(ms)}</option>
              ))}
            </select>
          </div>
        </fieldset>
        <label className="grid gap-1 text-caption text-support sm:w-32">Display unit
          <select className="form-control" value={unit} onChange={e => setUnit(e.target.value as Unit)}>
            <option value="GB">GB / hour</option><option>Mbps</option>
          </select>
        </label>
        <AutomaticDialog id={id} target={target} last={Date.parse(info.hours.at(-1)!)} />
        <div className="my-auto ml-auto text-right text-caption text-support">
          Time zone<br />{timeZone} · CEST
        </div>
      </section>
      {status ? status : !current ? (
        <section role="status" className="panel">
          <h2 className="text-subtitle">No data</h2>
          <p className="my-3 text-support">No prediction for Institution {id} on {day} at {time(target)} CEST. Select another replay window.</p>
          <button className="button-primary" onClick={reset}>Reset filters</button>
        </section>
      ) : (
        <>
          <section aria-label="Active model" aria-live="polite" className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-card border border-highlight/20 bg-panel px-4 py-1.5 text-support">
            <span className="flex items-center gap-3"><span className="size-2.5 rounded-full bg-prediction" />Active model</span>
            <strong className="text-subtitle text-highlight">{model === 'Fusion' ? 'Fusion 50/50' : 'XGBoost Fallback'}</strong>
            <strong className="border-main/20 text-main sm:border-l sm:pl-5">{model === 'Fusion' ? '24/24 hours available' : 'Incomplete 24-hour history'}</strong>
            <span className="lg:ml-auto desktop:mr-10">Target {interval(target)} · 1h ahead</span>
            {institutions.includes(example[0]) && days.get(date(example[1]))?.has(example[1]) && (
              <button className="min-h-touch cursor-pointer rounded-control border border-highlight/30 desktop:min-w-60 bg-selected px-4 text-control text-highlight hover:border-highlight"
                onClick={() => { setId(example[0]); setTarget(example[1]) }}>
                {model === 'Fusion' ? 'Fallback · Inst. 8, 3 Jun' : 'Fusion · Inst. 241, 10 Jul'}
              </button>
            )}
          </section>
          <section aria-label="Forecast metrics" className="grid gap-[var(--panel-gap)] min-[360px]:grid-cols-2 sm:grid-cols-3">
            <Metric label="Last observed" number={value(current.previousBytes)} note={interval(target - HOUR)} />
            <Metric primary label={model + ' forecast'} number={value(current.predictedBytes)}
              note={(current.predictedBytes > current.previousBytes ? '+' : '') + value(current.predictedBytes - current.previousBytes) + ' vs. previous hour'} />
            <Metric label="Previous-hour baseline" number={value(current.previousBytes)} note={interval(target)} />
          </section>
          <TrafficChart key={id + target} institution={id} points={points} unit={unit} onDetails={() => details.current?.showModal()} />
          <History points={points} id={id} day={day} unit={unit} model={model} />
          <footer className="flex flex-wrap justify-between gap-2 text-caption text-support">
            <span>{current.lstmBytes === null ? 'XGBoost only. The LSTM ensemble needs 24 consecutive hourly observations.'
              : '50% LSTM ensemble (' + value(current.lstmBytes) + ') + 50% XGBoost (' + value(current.xgbBytes) + ')'}</span>
            <span className="text-caption">CESNET-TimeSeries24</span>
          </footer>
          <dialog ref={details} aria-labelledby="forecast-title" className="panel m-auto w-[min(28rem,92%)] text-main backdrop:bg-black/70">
            <h2 id="forecast-title" className="text-subtitle">Forecast details</h2>
            <p className="my-3 text-support">Institution {id} · {day} · {interval(target)}</p>
            <p className="text-metric text-highlight">{value(current.predictedBytes)}</p>
            <p className="mt-3">{current.lstmBytes === null ? 'XGBoost Fallback' : 'Fusion 50/50'}</p>
            <p>LSTM ensemble · {current.lstmBytes === null ? 'Unavailable' : value(current.lstmBytes)}</p>
            <p>XGBoost · {value(current.xgbBytes)}</p>
            <p>GRU ensemble (comparison only) · {current.gruBytes == null ? 'Unavailable' : value(current.gruBytes)}</p>
            <p className="mt-3 text-support">Actual hidden until {time(target + HOUR)} CEST.</p>
            <form method="dialog" className="mt-4 text-right"><button className="button-primary">Close</button></form>
          </dialog>
        </>
      )}
    </>
  )
}

function Metric({ label, number, note, primary }: { label: string; number: string; note: string; primary?: boolean }) {
  return (
    <div className={`rounded-card border px-3 py-[var(--panel-gap)] ${primary ? 'min-[360px]:max-sm:order-first min-[360px]:max-sm:col-span-2 border-highlight/30 bg-selected' : 'border-main/10 bg-panel'}`}>
      <h2 className={`text-control ${primary ? 'text-highlight' : 'text-support min-[360px]:max-sm:min-h-[2lh]'}`}>{label}</h2>
      <p className="my-1 text-metric tabular-nums">{number}</p>
      <p className="text-caption text-support">{note}</p>
    </div>
  )
}

interface HistoryProps {
  points: Point[]
  id: string
  day: string
  unit: Unit
  model: string
}

function History({ points, id, day, unit, model }: HistoryProps) {
  const recent = points.slice(-3).reverse()
  const forecastLabel = recent.some(p => p.fallback !== recent[0]?.fallback) ? 'Forecast' : model
  const format = (n?: number) => n === undefined ? '—' : amount(n, unit)
  return (
    <section className="panel min-w-0 border border-main/10 py-2 md:px-5" aria-labelledby="history-heading">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
        <h2 id="history-heading" className="text-subtitle">Recent target hours</h2>
        <span className="text-caption text-support">Institution {id} / {day} / {unit}</span>
      </div>
      <div className="@container" role="region" aria-label="Recent forecasts">
        <div className="grid gap-2 @min-[37rem]:hidden">
          {recent.map((p, i) => (
            <MetricRow key={p.ms} primary={i === 0}
              title={(date(p.ms) !== day ? date(p.ms) + ' ' : '') + time(p.ms) + ' CEST'}
              status={i === 0 ? 'Forecast target' : p.observed === undefined ? 'No data' : 'Observed'}
              fields={[['Observed', format(p.observed)], [forecastLabel, format(p.predicted)], ['Previous hour', format(p.previous)]]} />
          ))}
        </div>
        <table className="hidden w-full @min-[37rem]:table text-left @min-[58rem]:table-fixed">
          <colgroup><col className="@min-[58rem]:w-[25%]" /><col /><col /><col /><col className="@min-[58rem]:w-[18%]" /></colgroup>
          <thead className="text-caption text-support">
            <tr>{['Target hour', 'Observed', forecastLabel, 'Previous hour', 'Status']
              .map(name => <th key={name} className="py-1 font-normal">{name}</th>)}</tr>
          </thead>
          <tbody>
            {recent.map((p, i) => (
              <tr key={p.ms} className="border-t border-main/10 first:bg-selected/50">
                <th className="py-1">{date(p.ms) !== day && date(p.ms) + ' '}{time(p.ms)} CEST</th>
                <td className="font-mono">{format(p.observed)}</td>
                <td className="font-mono text-highlight">{format(p.predicted)}</td>
                <td className="font-mono">{format(p.previous)}</td>
                <td className={i === 0 ? 'font-bold text-highlight' : ''}>{i === 0 ? 'Forecast target' : p.observed === undefined ? 'No data' : 'Observed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
