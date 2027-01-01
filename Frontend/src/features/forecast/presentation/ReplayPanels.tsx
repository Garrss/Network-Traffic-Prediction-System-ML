import { RecoveryPanel } from '@/app/PageState'
import { useEffect, useRef, useState } from 'react'
import type { HourlyForecast } from '../domain/forecast'
import { amount, date, HOUR, interval, time, type Point, type Unit } from '../application/replay'
import { Icon } from '@/app/Icon'

export type Selection = { id: string; target: number; example?: 'gap' | 'error' }

export function Metric({ label, unit, bytes, note, primary }: {
  label: string; unit: Unit; bytes: number; note: string; primary?: boolean
}) {
  return <article className={'panel border border-main/10 tabular-nums ' + (primary ? 'col-span-full @min-[36rem]:col-span-1' : '')}>
    <div className="flex justify-between gap-1 text-caption text-support">
      {label} · {unit}<span className={primary ? '' : 'hidden @min-[36rem]:block'}><Icon name="traffic-forecast" /></span>
    </div>
    <strong className={'my-0.5 block text-metric break-all ' + (primary ? 'text-highlight' : '')}>{amount(bytes, unit)}</strong>
    <p className="text-caption text-support">{note}</p>
  </article>
}

export function History({points, unit, full}: {points: Point[]; unit: Unit; full?: boolean}) {
  return <section className="panel border border-main/10">
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-subtitle">{full ? 'Demo history' : 'Recent target hours'}</h2><span className="text-caption text-support">{unit}</span>
    </div>
    <table className="w-full table-fixed text-right text-xs tabular-nums @min-[30rem]:text-body">
      <thead className="text-support"><tr>
        {['CEST','Observed','Forecast','Baseline'].map(key =>
          <th key={key} className="py-2 first:w-[18%] first:text-left">{key}</th>)}
      </tr></thead>
      <tbody>{points.slice(full ? 0 : -3).reverse().map((point,i) => <tr key={point.ms} className="border-t border-main/10">
        <th scope="row" className="py-3 text-left font-medium">{full && <span className="block text-xs text-support">{date(point.ms).slice(0,-5)}</span>}{time(point.ms)}</th>
        {(['observed','predicted','previous'] as const).map(key =>
          <td key={key} className={'break-all ' + (key === 'predicted' ? 'text-highlight' : 'text-support')}>
            {point[key] !== undefined ? amount(point[key],unit) : !i && key === 'observed' ? 'Hidden' : '—'}
          </td>)}
      </tr>)}</tbody>
    </table>
  </section>
}

export function Details({row, model, target, unit, onClose, playground}: {
  row: HourlyForecast; model: string; target: number; unit: Unit; onClose: () => void; playground: string
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({preventScroll:true}); window.scrollTo(0,0) }, [])
  const fallback = row.lstmBytes === null || model === 'XGBoost'
  const components = [
    ['XGBoost · ' + (fallback ? '100%' : '50%'), row.xgbBytes],
    [fallback ? 'LSTM ensemble' : 'LSTM ensemble · 50%', row.lstmBytes],
    ['GRU · Comparison only', row.gruBytes],
  ] as const
  return <section className="panel grid gap-4 border border-main/10">
    <h2 ref={heading} tabIndex={-1} className="text-subtitle outline-none">Forecast details</h2>
    <div className="text-highlight">{interval(target)}　/　{model}</div>
    <strong className="text-display">{amount(row.predictedBytes,unit)} {unit}</strong>
    <dl>{components.map(([label,value]) => <div key={label} className="flex flex-wrap justify-between gap-2 border-t border-main/10 py-4">
      <dt className="text-support">{label}</dt><dd>{value == null ? 'Unavailable' : amount(value,unit) + ' ' + unit}</dd>
    </div>)}</dl>
    <p>{model === 'XGBoost' ? 'Only XGBoost contributes to this forecast.' : fallback ? 'LSTM needs 24 consecutive hours.' : 'GRU has no weight in the Fusion forecast.'}</p>
    <p className="text-support">Actual hidden until {time(target+HOUR)} CEST.</p>
    <div className="flex flex-wrap gap-3">
      <button className="form-control min-w-24 cursor-pointer" onClick={onClose}>Close</button>
      <a className="button-primary" href={playground}>Why this forecast?</a>
    </div>
  </section>
}

const presets: Selection[] = [
  {id:'241',target:Date.parse('2024-07-10T12:00Z')},
  {id:'241',target:Date.parse('2024-07-10T13:00Z')},
  {id:'8',target:Date.parse('2024-06-03T12:00Z')},
  {id:'8',target:Date.parse('2024-06-03T00:00Z')},
]

export function ReplayFilters({selection, institutions, hours, choose}: {
  selection: Selection; institutions: string[]; hours: number[]; choose: (value: Selection) => void
}) {
  const [id,setId] = useState(selection.id)
  const [target,setTarget] = useState(selection.target)
  const days = [...new Set(hours.map(date))]
  const available = (p: Selection) => institutions.includes(p.id) && hours.includes(p.target)
  return <section className="panel grid gap-3 border border-main/10">
    <h2 className="text-subtitle">Choose a replay</h2>
    <p className="text-caption text-support">Institution　/　Date　/　Target hour in CEST</p>
    {presets.filter(available).map(p => <button key={p.target} onClick={() => choose(p)}
      aria-pressed={selection.id===p.id && selection.target===p.target && !selection.example}
      className="form-control cursor-pointer text-left aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">
      {p.id}　/　{date(p.target)}　/　{time(p.target)}
    </button>)}
    <h3 className="mt-3 font-bold">Replay examples</h3>
    <div className="flex flex-wrap gap-3">
      {available(presets[0]!) && <button className="form-control cursor-pointer" onClick={() => choose({...presets[0]!,example:'gap'})}>Missing hour</button>}
      <button className="form-control cursor-pointer" onClick={() => choose({id,target,example:'error'})}>Service error</button>
    </div>
    <details className="mt-2 border-t border-main/10">
      <summary className="cursor-pointer py-3 text-highlight">Custom replay</summary>
      <div className="grid items-end gap-3 @min-[40rem]:grid-cols-3">
        <label>Institution<select className="form-control mt-1 block w-full" value={id} onChange={e=>setId(e.target.value)}>
          {institutions.map(i=><option key={i}>{i}</option>)}
        </select></label>
        <label>Replay date<select className="form-control mt-1 block w-full" value={date(target)}
          onChange={e=>setTarget(hours.find(h=>date(h)===e.target.value)!)}>
          {days.map(day=><option key={day}>{day}</option>)}
        </select></label>
        <label>Replay window<select className="form-control mt-1 block w-full" value={target} onChange={e=>setTarget(Number(e.target.value))}>
          {hours.filter(h=>date(h)===date(target)).map(h=><option key={h} value={h}>{interval(h)}</option>)}
        </select></label>
        <button className="button-primary" onClick={()=>choose({id,target})}>Apply filters</button>
      </div>
    </details>
  </section>
}

export function ReplayStatus({retry, missing, onAlternative, alternative='Edit filters'}: {
  retry?: () => void; missing?: number; onAlternative?: () => void; alternative?: string
}) {
  if (!retry) return <section role="status" className="panel grid gap-4">
    <h2 className="text-subtitle">Loading forecasts…</h2>
    {[85,60,95,70].map(width=><div key={width} style={{width:width+'%'}} className="h-4 rounded-control bg-main/10 motion-safe:animate-pulse" />)}
  </section>
  return <RecoveryPanel title={missing !== undefined ? 'No forecast for this hour' : 'Forecasts unavailable'}
    retry={retry} retryLabel={missing !== undefined ? 'Reset filters' : 'Retry'}
    alternative={onAlternative && <button className="form-control cursor-pointer" onClick={onAlternative}>{alternative}</button>}>
    {missing !== undefined ? 'No data for ' + interval(missing) + '. Choose another target hour.'
      : 'The forecast service did not respond.' + (alternative === 'Edit filters' ? ' Your settings are still available.' : '')}
  </RecoveryPanel>
}
