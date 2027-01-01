import {sessionSource} from '../../automation/application/context'
import { useEffect, useRef, useState } from 'react'
import { Brand, Navigation } from '@/app/DashboardLayout'
import { Dialog } from '@/app/Dialog'
import { pages } from '@/app/navigation'
import type { Session } from '../../automation/domain/session'
import { useSession } from '../../automation/presentation/SessionProvider'
import { Progress, clock, day, mb, panel, secondary, stamp } from '../../forecast/presentation/ReplayResults'
import { mbps, reservations, type Limit } from '../application/reservation'

const hour=3600000
const period=(time:number)=>stamp(time)+'–'+clock(time+hour)+' UTC'
const volume=(n?:number)=>n===undefined?'—':mb(n)+' MB'
const percent=(n?:number)=>n===undefined?'—':n.toFixed(2)+'%'
const card=panel+' p-4'
const button=secondary+' max-sm:!px-2 max-sm:text-label md:min-w-24'
const dashboard=()=>{window.location.hash='traffic-forecast'}

export function DynamicReservation({session}:{session:Session}) {
  const {dispatch}=useSession()
  const {source,status,total,intervalMs,institution}=session
  const [limit,setLimit]=useState<Limit>(source.xgbOnly?1:5)
  const [review,setReview]=useState<number>()
  const details=useRef<HTMLDialogElement>(null)
  const menu=useRef<HTMLDialogElement>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  const {policies,start,cutoff,count,margin,example}=reservations(session,review)
  const policy=policies[limit]
  const {rows,evaluated,congested,rate,waste,shortfall}=policy
  const latest=rows.at(-1)!
  const last=rows.findLast(r=>!r.pending)
  const closed=rows.length-Number(latest.pending)
  const end=start+(total-1)*hour
  const running=status==='running'
  const paused=status==='paused'
  const live=session.target+(!source.csv && ['processing','failed','completed'].includes(status)?hour:0)
  const previous=cutoff>start
  const canNext=cutoff<live || paused || running
  function pause(){
    if(running) dispatch({type:'pause',now:Date.now()})
  }
  function toggle(){
    setReview(undefined)
    if(running) pause()
    if(paused) dispatch({type:'resume',now:Date.now()})
  }
  function move(direction:number){
    if((direction<0 && !previous) || (direction>0 && !canNext)) return
    pause()
    const next=cutoff+direction*hour
    setReview(next<live?next:undefined)
    if(next>live) dispatch({type:'step',now:Date.now()})
  }
  useEffect(()=>{window.scrollTo(0,0);heading.current?.focus()},[])
  useEffect(()=>{
    if(running && (review!==undefined || details.current?.open)) pause()
    function key(e:KeyboardEvent){
      if(e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      if(e.key==='Escape') dashboard()
      else if(e.key==='ArrowLeft') move(-1)
      else if(e.key==='ArrowRight') move(1)
      else if(e.key===' ' && !(e.target instanceof Element && e.target.closest('button,a'))) toggle()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const active=review!==undefined?'Paused':running?'Playing':status[0]!.toUpperCase()+status.slice(1)
  const speed=intervalMs===hour?'1h':intervalMs/1000+'s'
  return <div data-reservation className="mx-auto max-w-[80rem] px-4 pb-6 md:px-8 lg:px-14 text-caption tabular-nums wrap-anywhere">
    <header className="flex min-h-19 items-center gap-4 border-b border-divider">
      <Brand/><span className="text-support max-md:hidden ml-10">Bandwidth Simulation　 /　 {sessionSource(session)}</span>
      <button className={secondary+' ml-auto'} onClick={()=>menu.current?.showModal()}>Demo index</button>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-4 py-5">
      <div><h1 tabIndex={-1} ref={heading} className="text-display tracking-tight max-sm:text-[clamp(1.3rem,6.7vw,1.625rem)]">Bandwidth reservation</h1>
        <p className="mt-2 text-support">Institution {institution}　/　{day(start)===day(end)?day(start):new Date(start).getUTCMonth()===new Date(end).getUTCMonth()?new Date(start).getUTCDate()+'–'+day(end):day(start)+'–'+day(end)} {new Date(end).getUTCFullYear()}　/　UTC</p></div>
      <div role="group" aria-label="Congestion limit" className="flex items-center gap-2 max-sm:w-full">
        <strong className="mr-auto sm:mr-5">Congestion limit</strong>
        {(limit===5 ? [5,1] as const : [1,5] as const).map(n=><button key={n} className={(limit===n?'button-primary':secondary)+' min-w-16 sm:min-w-19'}
          aria-pressed={limit===n} onClick={()=>setLimit(n)}>{n}%{limit===n && <span aria-hidden="true"> ✓</span>}</button>)}
      </div>
    </div>
    <section className={panel+' grid grid-cols-2 md:grid-cols-[1fr_1fr_1.8fr] lg:grid-cols-[1fr_1fr_2.7fr] items-center gap-x-4 gap-y-2 px-4 py-3'}>
      <Progress label="Forecasts generated" value={rows.length} total={total}/>
      <Progress label="Observations received" value={count} total={total}/>
      <strong className="text-highlight md:text-right">{last && last.actual===undefined?'Observation missing':count?'Observation available':'Awaiting observation'}</strong>
      <div className="col-span-2 md:col-span-3 md:col-start-1 md:row-start-2 max-md:row-start-3 flex flex-wrap justify-between gap-1 text-support md:pr-28">
        <span>{sessionSource(session)}　/　{stamp(latest.time)} UTC</span>
        {latest.pending && <span>Awaiting observation · {stamp(latest.time+hour)} UTC</span>}
      </div>
      <button className={secondary+' justify-self-end md:col-start-3 md:row-start-2'} onClick={()=>{pause();details.current?.showModal()}}>Details</button>
    </section>
    <section className={panel+' mt-3 flex flex-wrap gap-3 items-center justify-between p-4'}>
      <div className="w-full md:w-2/5 lg:w-96">
        <strong>{active}　/　{closed} of {total} hours closed</strong>
        <progress aria-label="Hours closed" className="activity-progress block mt-2" max={total} value={closed}/>
        <p className="mt-1 text-support max-md:hidden">{speed} per hour</p>
      </div>
      <div className="grid grid-cols-3 gap-2 max-md:w-full">
        <button className={button} disabled={!previous} onClick={()=>move(-1)}>Previous</button>
        {status==='failed' && review===undefined ? <button className="button-primary" onClick={()=>dispatch({type:'retry'})}>Retry</button> :
          <button className="button-primary max-sm:!px-2 max-sm:text-label" disabled={!paused&&!running&&review===undefined} onClick={toggle}>{running?'Pause':paused?'Resume':review!==undefined?'Latest':active}</button>}
        <button className={button} disabled={!canNext} onClick={()=>move(1)}>Next hour</button>
      </div>
      {status==='failed' && <p role="alert">{session.error}</p>}
    </section>
    <div className="my-4 grid gap-4 md:grid-cols-2 md:min-h-59">
      <section role="status" aria-atomic="true" className="rounded-card border border-highlight/25 bg-selected p-4">
        <h2 className="text-subtitle">{latest.pending?'Recommended capacity':'Last recommendation'}</h2>
        <p className="mt-1 text-support">{period(latest.time)}</p>
        {latest.reserved===undefined ? <p className="my-4 text-highlight">Capacity unavailable. No earlier observations for the P99 estimate.</p> : <>
          <p className="text-display text-highlight my-2 max-lg:text-[1.875rem]">{mbps(latest.reserved)} Mbps</p>
          <strong>{volume(latest.reserved)} over one hour</strong></>}
        {source.csv?.choice==='LSTM ensemble' && <p className="mt-2">Policy simulation uses {limit===5?'Fusion':'XGBoost'}. Your session uses LSTM.</p>}
        <p className="mt-4">Forecast　{volume(latest.predicted)}</p>
        <p className="mt-2 text-support">{limit===1?'XGBoost + 99th percentile residual · '+(example?'Demo margin':'Estimated'):(latest.fallback?'XGBoost fallback':'Fusion 50/50')+'　×　3　·　200% margin'}</p>
      </section>
      <section className={card}>
        <div className="flex justify-between items-center gap-2"><h2 className="text-subtitle">Last closed hour</h2>
          {last?.delta!==undefined && <strong className={last.delta<0?'text-highlight':''}>{last.delta<0?'Congested':'Covered'}</strong>}</div>
        {!last?<p className="mt-5 text-support">Awaiting first observation</p>:<>
          <p className="mt-1 text-support">{period(last.time)}</p>
          {([['Reserved',last.reserved],['Actual',last.actual]] as const).map(([label,value])=><div className="mt-4" key={label}>
            <div className="flex justify-between"><span className="text-support">{label}</span><strong>{volume(value)}</strong></div>
            <div className="mt-1 h-2 rounded-full bg-main/15"><div className={'h-full rounded-full '+(label==='Reserved'?'bg-prediction':'bg-main')}
              style={{width:100*(value??0)/Math.max(1,last.actual??0,last.reserved??0)+'%'}}/></div>
          </div>)}
          <p className={'mt-5 font-bold '+((last.delta??0)<0?'text-highlight':'')}>{last.actual===undefined?'Observation missing':last.delta===undefined?'Reservation unavailable':
            (last.delta<0?'Shortfall　':'Unused capacity　')+volume(Math.abs(last.delta))}</p>
        </>}
      </section>
    </div>
    <section className={card+' md:min-h-38'}>
      <div className="flex justify-between gap-2"><h2 className="text-subtitle">Replay totals</h2>
        <span className="text-support">{congested} of {evaluated} congested</span></div>
      <dl className="grid grid-cols-3 gap-2 mt-5 max-sm:text-label">
        {Object.entries({'Congestion':percent(rate),'Waste · GB':evaluated?(waste/1e9).toFixed(4):'—','Shortfall · GB':evaluated?(shortfall/1e9).toFixed(4):'—'}).map(([label,value])=>
          <div key={label}><dt className="text-support">{label}</dt><dd className={'text-metric mt-1 max-sm:text-base '+(label==='Congestion' && rate!==undefined && rate>limit?'text-highlight':'')}>{value}</dd></div>)}
      </dl>
    </section>
    <footer className="mt-7">
      <div className="grid grid-cols-2 gap-3 sm:flex">
        <button className={secondary+' sm:min-w-44'} onClick={dashboard}>Dashboard</button>
        <a className={secondary+' sm:min-w-44'} href="#traffic-forecast?chart">Traffic chart</a>
      </div>
      <p className="text-support mt-4"><span className="md:hidden">{speed} per hour · </span>{source.csv?'Local CSV simulation only.':'Historical simulation only.'} The limit is a calibration target, not a guarantee for this replay.</p>
    </footer>
    <Dialog ref={menu} aria-label="Demo index" className="panel m-auto w-[min(32rem,95%)]">
      <button className={secondary+' mb-4'} onClick={()=>menu.current?.close()}>Close</button>
      <div onClick={()=>menu.current?.close()}><Navigation page={pages[2]}/></div>
    </Dialog>
    <Dialog ref={details} aria-label="Reservation details" className="panel m-auto w-[min(46rem,96%)]">
      <div className="flex items-center justify-between gap-2"><h2 className="text-subtitle">Policy comparison</h2><button className={secondary} onClick={()=>details.current?.close()}>Close</button></div>
      <p className="my-3 text-support">Institution {institution} · {count} observations · Only closed hours contribute to totals.</p>
      <div className="grid sm:grid-cols-2 gap-3">{([5,1] as const).map(n=>{
        const p=policies[n]
        return <button key={n} aria-pressed={n===limit} className={card+' cursor-pointer text-left aria-pressed:border-highlight'} onClick={()=>setLimit(n)}>
          <strong className="text-highlight">{n}% · {n===5?'Fusion × 3':'XGBoost + P99'}</strong>
          <p>Congestion　{percent(p.rate)}</p>
          <p>Waste　{p.evaluated?volume(p.waste):'—'}</p>
          <p>Shortfall　{p.evaluated?volume(p.shortfall):'—'}</p>
          <p>{p.rate===undefined?'Awaiting data':p.rate>n?'Above target':'Within target'}</p>
        </button>
      })}</div>
      <p className="text-support my-3">The 1% policy uses {example?'the rounded demo P99 margin from the design':'a P99 estimate from before this replay'} ({volume(margin)}). Switching policies preserves the forecast session.</p>
      <h3 className="text-subtitle mt-5">Reservation timeline · {limit}%</h3>
      <p className="my-2 text-support">Select an hour to inspect its recommendation.</p>
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-right max-sm:text-label">
          <thead className="sticky top-0 bg-panel"><tr>{['UTC','Reserved MB','Actual MB','Waste MB','Shortfall MB'].map(h=><th key={h} className="first:text-left">{h}</th>)}</tr></thead>
          <tbody>{rows.slice().reverse().map(r=><tr className="border-t border-divider" key={r.time}>
            <td className="text-left"><button className="cursor-pointer min-h-touch text-highlight underline" onClick={()=>{setReview(r.time<live?r.time:undefined);details.current?.close()}}>{stamp(r.time)}</button></td>
            <td>{r.reserved===undefined?'—':mb(r.reserved)}</td>
            <td>{r.pending?'Pending':r.actual===undefined?'Missing':mb(r.actual)}</td>
            <td>{r.delta===undefined?'—':mb(Math.max(0,r.delta))}</td>
            <td>{r.delta===undefined?'—':mb(Math.max(0,-r.delta))}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </Dialog>
  </div>
}
