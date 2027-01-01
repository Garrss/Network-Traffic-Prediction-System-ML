import { useState } from 'react'
import { timeline } from '../application/timeline'
import type { Session } from './SimulationPlayer'
import { Icon } from '@/app/Icon'

export const stamp = (iso:string) => new Date(iso).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}).replace(',','')
export const gb = (bytes:number)=>(bytes/1e9).toFixed(4)
export const panel = 'panel border border-main/10'
const series = [
  ['reservedBytes','Reserved','var(--color-prediction)'],
  ['observedBytes','Observed','var(--color-main)'],
  ['predictedBytes','Forecast','var(--color-highlight)'],
] as const

export function ReservationTimeline({rows,metrics,start,hours,elapsedHours}:Session) {
  const [hover,setHover] = useState<number>()
  const {peak,slots} = timeline(start,hours,rows)
  const max = peak*1.12
  const x = (i:number)=>1000*(i+.5)/hours
  const y = (n:number)=>200-200*n/max
  const current = hover===undefined?undefined:slots[hover]
  const observed = rows.reduce((total,row)=>total+row.observedBytes,0)/1e9
  const cards = [
    ['Reserved',metrics.reservedGB,'table'],['Observed',observed,'traffic-forecast'],
    ['Unused',metrics.wasteGB,'bandwidth-simulation'],['Shortfall',metrics.shortfallGB,'info'],
  ] as const
  return <>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map(([title,value,icon],i)=><div key={title} className={panel+' min-w-0 md:min-h-[90px] '+(!i?'border-highlight/30 bg-selected text-highlight':'')}>
        <dt className="flex justify-between text-caption text-support">{title} · GB<span className="text-highlight"><Icon name={icon}/></span></dt>
        <dd className="mt-1 text-metric font-bold tabular-nums break-all">{rows.length?value.toFixed(3):'—'}</dd>
      </div>)}
    </dl>
    <figure className={panel} onMouseLeave={()=>setHover(undefined)}>
      <figcaption className="flex items-center justify-between"><strong className="text-subtitle">Reservation timeline</strong><span className="text-support">GB</span></figcaption>
      <div className="my-3 flex flex-wrap gap-3 text-xs md:gap-10 md:text-caption">
        {series.map(([key,label,color])=><span key={key} className="flex items-center gap-1">
          <span className="w-4 border-t-2" style={{borderColor:color,borderStyle:label==='Forecast'?'dashed':'solid'}}/>{label}</span>)}
      </div>
      <div className={'relative mt-5 mr-5 ml-10 h-40 md:h-48 '+(hours>24?'mb-14':'mb-9')}>
        {[0,1,2,3,4].map(n=><div key={n} className="absolute w-full border-t border-main/15" style={{bottom:n*25+'%'}}>
          <span className="absolute -left-11 -translate-y-1/2 text-xs text-support">{rows.length?(max*n/4e9).toFixed(2):''}</span>
        </div>)}
        {Array.from({length:5},(_,n)=>Math.min(hours-1,Math.floor(hours*n/4))).map((hour,n)=>
          <span key={n} data-axis="hour" className="absolute top-full mt-2 -translate-x-1/2 text-xs text-support"
            style={{left:x(hour)/10+'%'}}>
            {hours>24 && <span className="block whitespace-nowrap">{stamp(new Date(Date.parse(start)+hour*3600000).toISOString()).slice(0,6)}</span>}
            {new Date(Date.parse(start)+hour*3600000).toISOString().slice(11,16)}
          </span>)}
        <svg aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none" className="absolute size-full overflow-visible">
          {slots.map((r,i)=>r && <rect key={i} x={x(i)-320/hours} width={640/hours} y={y(Math.max(r.observedBytes,r.reservedBytes))}
            height={Math.abs(y(r.observedBytes)-y(r.reservedBytes))} fill={r.observedBytes>r.reservedBytes?'var(--color-prediction)':'var(--color-support)'} opacity={r.observedBytes>r.reservedBytes?.8:.22}/>)}
          {series.map(([key,,color])=><g key={key} fill={color}>
            <path d={slots.map((r,i)=>r?(slots[i-1]?'L':'M')+x(i)+' '+y(r[key]):'').join(' ')}
              fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeDasharray={key==='predictedBytes'?'5 5':undefined}/>
            {slots.map((r,i)=>r && <circle key={i} r="2.5" cx={x(i)} cy={y(r[key])}/>)}
          </g>)}
        </svg>
        {slots.map((r,i)=>r && <button key={i} className="absolute h-full -translate-x-1/2 hover:bg-main/10"
          style={{left:x(i)/10+'%',width:95/hours+'%'}} onFocus={()=>setHover(i)} onBlur={()=>setHover(undefined)}
          onMouseEnter={()=>setHover(i)} onClick={()=>setHover(i)} onKeyDown={e=>{if(e.key==='Escape')setHover(undefined)}}
          aria-label={stamp(r.hourStart)+' UTC '+series.map(([key,label])=>label+' '+gb(r[key])+' GB').join(', ')}/>)}
        {current && <div role="tooltip" className="chart-tooltip top-0 right-0">
          {stamp(current.hourStart)} UTC
          {series.map(([key,label])=><p key={key}>{label}　{gb(current[key])} GB</p>)}
        </div>}
        {!elapsedHours && <p className="absolute top-1/2 left-3 text-support">Press Play to start.</p>}
      </div>
      <p className="text-highlight">{metrics.congestion===null?'No hours evaluated yet':
        rows.filter(r=>r.observedBytes>r.reservedBytes).length+' of '+metrics.targets+' hours congested　·　'+(100*metrics.congestion).toFixed(2)+'%'}</p>
      <p className="mt-1 text-caption text-support">UTC　·　Orange bars show shortfall. Gray bars show unused volume.</p>
    </figure>
  </>
}

export function HourlyAllocation({rows}:Pick<Session,'rows'>) {
  return <section className={panel+' min-w-0'}>
    <h3 className="mb-2 text-subtitle">Hourly allocation</h3>
    <div className="hidden overflow-x-auto md:block" tabIndex={0} role="region" aria-label="Hourly allocation in GB">
      <table className="w-full min-w-[630px] text-left text-caption tabular-nums">
        <thead className="text-support"><tr>{['UTC','Forecast','Reserved','Mbps','Observed','Unused','Shortfall'].map(h=><th key={h} className="py-2">{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr className="h-[38px] border-t border-main/10" key={r.hourStart}>
          <th scope="row" className="font-normal">{stamp(r.hourStart).slice(0,-3)}{r.fallback?' *':''}</th>
          <td>{gb(r.predictedBytes)}</td><td className="text-highlight">{gb(r.reservedBytes)}</td>
          <td>{r.reservedMbps.toFixed(4)}</td><td>{gb(r.observedBytes)}</td>
          <td>{gb(Math.max(0,r.reservedBytes-r.observedBytes))}</td><td className={r.shortfallBytes?'text-highlight':''}>{gb(r.shortfallBytes)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="divide-y divide-main/10 md:hidden">
      {rows.map(row=><article key={row.hourStart} className="py-3">
        <h4 className="font-bold">{stamp(row.hourStart)} UTC{row.fallback?' *':''}</h4>
        <dl className="mt-2 grid grid-cols-3 gap-2 text-caption tabular-nums">
          {Object.entries({
            'Forecast GB':gb(row.predictedBytes), 'Reserved GB':gb(row.reservedBytes), Mbps:row.reservedMbps.toFixed(4),
            'Observed GB':gb(row.observedBytes), 'Unused GB':gb(Math.max(0,row.reservedBytes-row.observedBytes)), 'Shortfall GB':gb(row.shortfallBytes),
          }).map(([label,value])=><div key={label}><dt className="text-support">{label}</dt>
            <dd className={'break-all '+(label==='Reserved GB'||(label==='Shortfall GB'&&row.shortfallBytes)?'text-highlight':'')}>{value}</dd>
          </div>)}
        </dl>
      </article>)}
    </div>
    {!rows.length && <p className="text-caption text-support">No allocation recorded yet.</p>}
    {rows.some(r=>r.fallback) && <p className="text-caption text-support">* XGBoost fallback</p>}
  </section>
}
