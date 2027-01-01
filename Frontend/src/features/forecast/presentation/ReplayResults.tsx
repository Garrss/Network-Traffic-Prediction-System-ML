import type { Session } from '../../automation/domain/session'
import { HOUR } from '../application/replay'
import type { HourlyForecast } from '../domain/forecast'

export const mb = (bytes: number) => (bytes / 1e6).toFixed(3)
export const clock = (ms: number) => new Date(ms).toISOString().slice(11,16)
export const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', {timeZone:'UTC', day:'numeric', month:'short'})
export const stamp = (ms: number) => day(ms) + ' · ' + clock(ms)
export const secondary = 'button-secondary border-line-control/70 bg-input text-main max-sm:px-3'
export const panel = 'rounded-card border border-main/10 bg-panel'

// The local report specifies P99 but does not include the trained residual margin.
// Estimate it exclusively from targets before the start of this replay.
export function estimateMargin(series: Session['source']['series'], start: number) {
  const errors: number[] = []
  for (const [time,row] of series) {
    if (time < start) errors.push(row.observedBytes - row.xgbBytes)
  }
  errors.sort((a,b) => a-b)
  return errors.length ? Math.max(0, errors[Math.ceil(errors.length * .99)-1]!) : undefined
}

export function reserved(row: HourlyForecast, xgb: boolean, margin?: number) {
  if (xgb && margin === undefined) return '—'
  const bytes = xgb ? row.xgbBytes + margin! : row.predictedBytes * 3
  return (bytes * 8 / 3.6e9).toFixed(5)
}

type Results = {session: Session; inspect: (i: number) => void; margin?: number}

export function ResultsTable({session,inspect,margin,full}: Results & {full?: boolean}) {
  const {history,source} = session
  return <table className="w-full text-right text-caption tabular-nums">
    <thead className="text-support"><tr>
      <th className="py-3 text-left font-normal">UTC</th>
      <th className="font-normal">Forecast · MB</th>
      <th className="font-normal">Reserved · Mbps{source.xgbOnly && '*'}</th>
    </tr></thead>
    <tbody>{history.slice(full ? 0 : -5).reverse().map((row,index) => {
      const i = history.length-1-index
      const ms = Date.parse(row.hourStart)
      return <tr key={row.hourStart} className={'relative border-t border-divider hover:bg-input ' +
        (!index ? 'font-bold text-highlight ' : '') + (!full && index >= 3 ? 'max-lg:hidden' : '')}>
        <td className="text-left">
          <button className="min-h-12 cursor-pointer after:absolute after:inset-0" aria-label={'Inspect ' + stamp(ms)}
            onClick={() => inspect(i)}>{full && <span className="block text-label">{day(ms)}</span>}{clock(ms)}</button>
        </td>
        <td>{mb(row.predictedBytes)}</td><td>{reserved(row,!!source.xgbOnly,margin)}</td>
      </tr>
    })}</tbody>
  </table>
}

export function ReplayChart({history,total,inspect,start,paused}: {
  history: readonly Pick<HourlyForecast,'hourStart'|'predictedBytes'>[]
  total: number
  inspect: (i:number)=>void
  start: number
  paused: boolean
}) {
  const latest = history.at(-1)
  const positions = new Map(history.map((row,i)=>[Date.parse(row.hourStart),i]))
  const peak = Math.max(100, ...history.map(row => row.predictedBytes / 1e6))
  const top = Math.ceil(peak/50)*50
  return <section className={panel + ' min-w-0 p-4 md:p-5 flex flex-col'}>
    <div className="flex justify-between items-center">
      <h2 className="text-subtitle">Hourly forecast</h2><span className="text-caption text-support">MB　/　UTC</span>
    </div>
    <div className="mt-8 mb-9 ml-8 relative min-h-32 flex-1 text-label text-support lg:min-h-52">
      {[0,50,100].map(p => <div key={p} style={{bottom:p+'%'}} className="absolute w-full border-t border-divider">
        <span className="absolute right-full mr-2 -translate-y-1/2">{top*p/100}</span>
      </div>)}
      <div className="absolute inset-0 flex">
        {Array.from({length:total},(_,i) => {
          const time = start+i*HOUR
          const index = positions.get(time) ?? -1
          const row = history[index]
          const last = index === history.length-1
          return <div key={i} className="relative flex flex-1 items-end justify-center">
            {row ? <button data-forecast-target={last || undefined} data-hour={i+1}
              aria-label={'Hour '+(i+1)+' · '+stamp(time)+' UTC · '+mb(row.predictedBytes)+' MB'}
              title={stamp(time)+' UTC · '+mb(row.predictedBytes)+' MB'}
              onClick={() => inspect(index)} className="group absolute inset-0 flex items-end justify-center cursor-pointer">
              <span className={'w-[68%] max-w-14 min-h-0.5 rounded-t-[2px] group-hover:bg-highlight motion-safe:transition-[height] ' +
                (last ? 'bg-[#ff894f]' : 'bg-[#d7cdc4]')} style={{height:row.predictedBytes/1e6/top*100+'%'}} />
            </button> : <span className="h-0.5 w-[68%] max-w-14 bg-line-control/60" />}
            {i % Math.ceil(total/8) === 0 && <span className={'absolute top-full mt-2 '+
              (i % Math.ceil(total/4) ? 'max-sm:hidden' : '')}>{clock(time).slice(0,2)}</span>}
          </div>
        })}
      </div>
    </div>
    <p className="text-caption font-bold text-highlight">
      {latest ? <>Latest　/　{stamp(Date.parse(latest.hourStart))}　·　{mb(latest.predictedBytes)} MB</> :
        paused ? 'Schedule saved · Resume to start' : 'No forecasts run'}
    </p>
  </section>
}

export function Progress({label,value,total}: {label:string;value:number;total:number}) {
  return <div className="grid gap-1">
    <span className="text-caption text-support">{label}</span>
    <strong className={label === 'Forecasts generated' ? 'text-subtitle text-highlight' : 'text-subtitle'}>{value} / {total}</strong>
    <progress aria-label={label} value={value} max={total} className={'activity-progress h-1 ' +
      (label === 'Observations received' ? 'grayscale brightness-150' : '')} />
  </div>
}

