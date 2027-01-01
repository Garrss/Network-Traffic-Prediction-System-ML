import { compare } from '../application/compare'
import type { Population, Score } from '../domain/evaluation'

const names: Record<string,string> = {
  fusion_50_50: 'Fusion 50/50',
  fusion_50_50_fallback_xgb: 'Fusion + fallback',
  lstm_ensemble: 'LSTM ensemble',
  gru_ensemble: 'GRU ensemble',
  xgb_temporal_context_scene_residual: 'XGBoost',
  previous_busy_else_fusion: 'Busy-hour hybrid',
  previous_hour: 'Previous hour',
}
export const nameOf = (id: string) => names[id] ?? id
export const count = (n: number) => Math.round(n).toLocaleString('en-US')
export const decimal = (n: number) => n.toFixed(5)
const percent = (n: number) => n.toFixed(2) + '%'
export const signed = (n: number, format: (v:number)=>string) => (n > 0 ? '+' : '') + format(n).replace('-', '−')
const columns = [
  ['mae','MAE',decimal], ['rmse','RMSE',decimal], ['wape','WAPE',percent],
  ['bias','Bias',(n:number)=>signed(n,percent)], ['busyBias','Busy bias',(n:number)=>signed(n,percent)],
  ['shortfall','Shortfall',count],
] as const
export type Sort = 'mae' | 'shortfall'
export const toggle = 'form-control cursor-pointer text-body font-medium aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight'
export const panel = 'panel border border-main/10'

function Chart({rows, metric, note}: {rows: Score[]; metric: Sort; note: string}) {
  const first = rows[0]!
  const scale = rows.at(-1)![metric] || 1
  const busy = metric === 'shortfall'
  const format = busy ? count : decimal
  return <section className={panel + ' py-4'}>
    <div className="flex items-center justify-between gap-1">
      <h2 className="text-subtitle">{busy ? 'Busy-hour shortfall' : 'Overall MAE'}</h2>
      <span className="text-caption text-support">{busy ? 'GB total' : 'GB / target'}</span>
    </div>
    <div className="my-1 flex items-center justify-between gap-2">
      <strong className="text-2xl text-highlight md:text-[26px]">{format(first[metric])}</strong>
      <strong>{nameOf(first.model)}</strong>
    </div>
    <ol>{rows.map(row => <li key={row.model}
      className={'grid min-h-9 grid-cols-[7.5rem_1fr_3.5rem] items-center gap-1 text-caption @min-[55rem]:text-body ' + (row===first?'font-bold text-highlight':'text-support')}>
      <span>{nameOf(row.model)}</span>
      <span aria-hidden="true" className="h-[9px] rounded-full bg-main/15">
        <span className={'block h-full rounded-full ' + (row===first?'bg-[#ff8048]':'bg-support')}
          style={{width:row[metric]/scale*100+'%'}} />
      </span>
      <span className={'text-right font-normal '+(row===first?'':'text-main')}>{format(row[metric])}</span>
    </li>)}</ol>
    <p className="mt-3 border-t border-main/10 pt-3.5 text-caption font-bold text-highlight">{note}</p>
  </section>
}

export function Comparison({data,sort,onSort}: {data:Population; sort:Sort; onSort:(sort:Sort)=>void}) {
  const {ranked, accuracy, busy, improvement, difference} = compare(data)
  const byBusy = ranked.toSorted((a,b)=>a.shortfall-b.shortfall)
  const rows = sort==='mae' ? ranked : byBusy
  const metrics: Sort[] = sort === 'mae' ? ['mae','shortfall'] : ['shortfall','mae']
  function best(row:Score,key:string) {
    return key==='mae' && row===accuracy || key==='shortfall' && row===busy
  }
  return <>
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {metrics.map(metric => metric==='mae'
        ? <Chart key={metric} rows={ranked} metric={metric} note={percent(improvement)+' lower than Previous hour'} />
        : <Chart key={metric} rows={byBusy} metric={metric} note={count(difference)+' GB less than '+nameOf(accuracy.model)} />)}
    </div>
    <section className={panel+' py-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subtitle">Forecast comparison</h2>
        <div className="flex gap-2" role="group" aria-label="Sort by lowest value">
          <button className={toggle+' min-w-[104px]'} aria-pressed={sort==='mae'} onClick={()=>onSort('mae')}>MAE ↑</button>
          <button className={toggle+' min-w-[132px]'} aria-pressed={sort==='shortfall'} onClick={()=>onSort('shortfall')}>Shortfall ↑</button>
        </div>
      </div>
      <table className="w-full text-right tabular-nums max-md:hidden" tabIndex={0}>
        <caption className="sr-only">Forecast comparison sorted by {sort==='mae'?'MAE':'shortfall'}, lowest first</caption>
        <thead className="text-caption text-support"><tr className="h-10">
          <th className="text-left">Forecast</th>
          {columns.map(([key,title])=><th key={key} className="px-2" aria-sort={key===sort?'ascending':undefined}>{title}</th>)}
        </tr></thead>
        <tbody>{rows.map(row=><tr key={row.model} className="h-[46px] border-t border-main/10 hover:bg-main/5">
          <th scope="row" className="text-left">{nameOf(row.model)}</th>
          {columns.map(([key,,format])=><td key={key}>
            <span className={'inline-block rounded-md border px-2 py-1 '+(best(row,key)?'border-highlight/50 bg-selected font-bold text-highlight':'border-transparent')}>
              {format(row[key])}
            </span>
          </td>)}
        </tr>)}</tbody>
      </table>
      <div className="mt-3 divide-y divide-main/10 md:hidden">
        {rows.map(row=><article key={row.model} className="py-3">
          <div className="flex flex-wrap justify-between gap-1">
            <h3 className="font-bold">{nameOf(row.model)}</h3>
            {(row===accuracy || row===busy) && <span className="text-caption text-highlight">{row===accuracy?'Lowest MAE':'Lowest shortfall'}</span>}
          </div>
          <dl className="mt-2 grid grid-cols-3 gap-2 text-caption tabular-nums">
            {columns.map(([key,title,format])=><div key={key}><dt className="text-support">{title}</dt>
              <dd className={best(row,key)?'font-bold text-highlight':''}>{format(row[key])}</dd></div>)}
          </dl>
        </article>)}
      </div>
      <p className="mt-1 text-caption text-support">MAE &amp; RMSE in GB per target　/　Shortfall in GB</p>
    </section>
  </>
}
