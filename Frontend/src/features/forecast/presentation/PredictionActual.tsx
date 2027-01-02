import { ServerExplanation } from './ServerExplanation'
import {sessionModel,sessionSource} from '../../automation/application/context'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/app/DashboardLayout'
import { Dialog } from '@/app/Dialog'
import type { Session } from '../../automation/domain/session'
import type { Detail } from '../../automation/application/schedule'
import { useSession } from '../../automation/presentation/SessionProvider'
import { comparison, serverComparison } from '../application/comparison'
import { HOUR } from '../application/replay'
import { clock, day, mb, panel, secondary, stamp } from './ReplayResults'
import { Progress } from './ReplayResults'

const value = (n?:number) => n === undefined ? '—' : mb(n)+' MB'
type Evaluation = ReturnType<typeof comparison>

function TrafficLines({points,total,start=points[0]!.time}: {points:Evaluation['points'];total:number;start?:number}) {
  const peak = Math.max(1,...points.flatMap(p=>[p.predicted,p.actual ?? 0]))
  const step = 10**Math.floor(Math.log10(peak/4))
  const top = Math.ceil(peak/(4*step))*4*step
  const x = (time:number) => (time-start)/HOUR/Math.max(total-1,1)*100
  const y = (n:number) => 100-100*n/top
  const ticks = Array.from({length:total},(_,i)=>start+i*HOUR)
  return <section className={panel+' p-4 md:p-6 flex flex-col'}>
    <div className="flex items-center justify-between"><h2 className="text-subtitle">Hourly traffic</h2>MB / UTC</div>
    <div className="flex gap-8 my-3 text-control"><span className="text-highlight">● Prediction</span><span>■ Actual</span></div>
    <div className="relative ml-9 mr-2 mt-3 mb-10 min-h-36 md:min-h-48 lg:min-h-58 flex-1 text-label text-support">
      {[0,25,50,75,100].map(p=><div key={p} style={{bottom:p+'%'}} className="absolute border-t border-divider w-full">
        <span className="absolute right-full mr-2 -translate-y-1/2">{Number((top*p/1e8).toPrecision(5))}</span></div>)}
      <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
        <line x1={x(points.at(-1)!.time)} x2={x(points.at(-1)!.time)} y2="100" stroke="#ff894f" opacity=".6" vectorEffect="non-scaling-stroke"/>
        {points.map((p,i)=>{
          const prev=points[i-1]
          if (!prev || prev.time+HOUR!==p.time) return null
          return <g key={p.time} strokeWidth="2">
            <line x1={x(prev.time)} x2={x(p.time)} y1={y(prev.predicted)} y2={y(p.predicted)} stroke="#ff894f" vectorEffect="non-scaling-stroke"/>
            {prev.actual!==undefined && p.actual!==undefined && <line x1={x(prev.time)} x2={x(p.time)} y1={y(prev.actual)} y2={y(p.actual)} stroke="white" strokeDasharray="5 5" vectorEffect="non-scaling-stroke"/>}
          </g>
        })}
      </svg>
      {points.map(p=><div key={p.time} className="absolute inset-y-0" style={{left:x(p.time)+'%'}}>
        <span title={stamp(p.time)+' · Prediction '+value(p.predicted)} style={{top:y(p.predicted)+'%'}} className="absolute size-1.5 rounded-full bg-[#ff894f] -translate-1/2" />
        {p.actual!==undefined && <span data-observation={p.time} title={stamp(p.time)+' · Actual '+value(p.actual)} style={{top:y(p.actual)+'%'}} className="absolute size-1.5 bg-white -translate-1/2"/>}
      </div>)}
      {ticks.map((t,i)=><div key={t} className="absolute top-full mt-2" style={{left:x(t)+'%'}}>
        <span className={'absolute '+(i===total-1 && i?'right-0':i?'-translate-x-1/2':'')+
          (i===total-1?'':i%Math.ceil(total/8)?' hidden':i%Math.ceil(total/4)?' max-sm:hidden':'')}>{clock(t).slice(0,2)}</span>
        {(!i || clock(t)==='00:00') && <span className={'absolute top-4 whitespace-nowrap '+(i && i>=total-1?'right-0':i?' -translate-x-1/2':'')}>{day(t)}</span>}
      </div>)}
    </div>
  </section>
}

export function ServerComparison({job}:{job:Detail}) {
  const {points,count,mae,rmse,wape,consistent}=serverComparison(job)
  const [review,setReview]=useState<number>()
  const [explain,setExplain]=useState(false)
  const latest=points.at(-1)
  const current=points.find(p=>p.runId===review)??latest
  const row=job.rows.find(r=>r.runId===current?.runId)
  const signed=(n?:number)=>n===undefined?'—':(n>0?'+':'')+value(n)
  const statuses={pending:'Pending',missing:'Missing',cancelled:'Cancelled',unavailable:'Unavailable',available:'Available'}
  const observed=(p:typeof points[number])=>p.actual!==undefined?value(p.actual):p.status?statuses[p.status]:'Unconfirmed'
  if(!consistent) return <p role="alert">The reported errors do not match the schedule. Refresh before comparing.</p>
  if(!current) return <p role="status">No predictions to compare for this schedule yet.</p>
  return <section aria-label="Prediction vs Actual" className="grid min-w-0 gap-4 tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-subtitle">Prediction vs Actual</h2>
      <span className="text-support">Institution {job.id_institution} · Schedule #{job.id} · {job.skipped.length} skipped</span>
    </div>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-live="polite">
      {Object.entries({'Evaluated hours':count+' / '+points.length,MAE:value(mae),RMSE:value(rmse),
        WAPE:wape===undefined?'—':(100*wape).toFixed(2)+'%'}).map(([label,n])=>
        <div key={label} className={panel+' p-3'}><dt className="text-support">{label}</dt>
          <dd className="text-subtitle text-highlight wrap-anywhere">{n}</dd></div>)}
    </dl>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[2fr_1fr]">
      <TrafficLines points={points} start={Date.parse(job.start)} total={job.hours}/>
      <section className={panel+' grid gap-3 p-4'}>
        <label className="grid gap-2 text-control">Review forecast
          <select className="form-control w-full min-w-0" value={review??''}
            onChange={e=>setReview(e.target.value?Number(e.target.value):undefined)}>
            <option value="">Follow latest</option>
            {points.slice().reverse().map(p=><option key={p.runId} value={p.runId}>{stamp(p.time)} UTC</option>)}
          </select>
        </label>
        <p>{stamp(current.time)} UTC · {current.model}</p>
        <dl className="grid gap-2">{Object.entries({Prediction:value(current.predicted),Actual:observed(current),
          'Signed error':signed(current.error),'Absolute error':value(current.error===undefined?undefined:Math.abs(current.error))})
          .map(([label,n])=><div key={label} className="flex flex-wrap justify-between gap-1"><dt>{label}</dt><dd className="font-bold">{n}</dd></div>)}</dl>
        <button className={secondary} aria-expanded={explain} onClick={()=>setExplain(!explain)}>
          {explain?'Hide explanation':'Explain forecast'}
        </button>
      </section>
    </div>
    {explain && row && <ServerExplanation job={job} row={row}/>}
    <p className="text-caption text-support">Error = prediction − actual. Only released pairs are evaluated. WAPE requires positive total observed traffic. Reviewing an hour keeps the schedule running.</p>
    <div role="region" aria-label="Hourly comparisons" tabIndex={0} className="max-h-64 overflow-auto">
      <table className="w-full whitespace-nowrap text-right text-caption">
        <thead className="sticky top-0 bg-panel"><tr>{['Hour UTC','Model','Prediction','Actual','Signed error','Absolute error'].map(h=>
          <th key={h} className="p-2 first:text-left">{h}</th>)}</tr></thead>
        <tbody>{points.slice().reverse().map(p=><tr key={p.runId} className="border-t border-divider">
          <th scope="row" className="p-2 text-left">{stamp(p.time)}</th><td>{p.model}</td>
          <td>{value(p.predicted)}</td><td>{observed(p)}</td><td>{signed(p.error)}</td>
          <td className="p-2">{value(p.error===undefined?undefined:Math.abs(p.error))}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}

export function PredictionActual({session,back,explain,reservation}: {
  session:Session;back:()=>void;explain:(index:number)=>void;reservation:()=>void
}) {
  const {dispatch}=useSession()
  const [review,setReview]=useState<number>()
  const details=useRef<HTMLDialogElement>(null)
  const heading=useRef<HTMLHeadingElement>(null)
  const {source,status,total,intervalMs}=session
  const live=comparison(session)
  const {points,count,cutoff,mae,rmse}=review===undefined?live:comparison(session,review)
  const latest=points.at(-1)!
  const last=points.filter(p=>!p.pending).at(-1)
  const running=status==='running'
  const model=sessionModel(session,session.history[points.length-1])
  const waiting=latest.pending ? stamp(latest.time+HOUR)+' UTC' : undefined
  const previous=cutoff>points[0]!.time
  const advance=review!==undefined || running || status==='paused'
  function pause() {
    if (running) dispatch({type:'pause',now:Date.now()})
  }
  function toggle() {
    setReview(undefined)
    if (running) pause()
    else if (status==='paused') dispatch({type:'resume',now:Date.now()})
  }
  function move(direction:number) {
    if (direction<0 && !previous) return
    if (cutoff+direction*HOUR<=live.cutoff) {
      pause()
      setReview(cutoff+direction*HOUR===live.cutoff?undefined:cutoff+direction*HOUR)
    } else if (advance) {
      pause()
      dispatch({type:'step',now:Date.now()})
    }
  }
  useEffect(()=>{window.scrollTo(0,0);heading.current?.focus()},[])
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      if (e.key==='Escape') back()
      else if (e.key==='ArrowLeft') move(-1)
      else if (e.key==='ArrowRight') move(1)
      else if (e.key===' ' && !(e.target instanceof HTMLButtonElement)) toggle()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  const showDetails=()=>{pause();details.current?.showModal()}
  return <div className="text-caption">
    <header className="flex min-h-19 gap-5 items-center border-b border-divider">
      <Brand/><span className="max-md:hidden text-support">Traffic Forecast　/　{sessionSource(session)}</span>
      <button className={secondary+' ml-auto'} onClick={back}>Dashboard</button>
    </header>
    <h1 ref={heading} tabIndex={-1} className="text-display max-sm:text-[1.625rem] mt-5">Prediction vs Actual</h1>
    <p className="mt-2 mb-4 text-support">Institution {session.institution}　/　{model}　/　{source.xgbOnly?1:5}% limit</p>
    <section className={panel+' grid grid-cols-2 md:grid-cols-[1fr_1fr_1.8fr] lg:grid-cols-[1fr_1fr_2.7fr] items-center gap-x-4 gap-y-2 px-4 py-3'}>
      <Progress label="Forecasts generated" value={points.length} total={total}/>
      <Progress label="Observations received" value={count} total={total}/>
      <strong className="text-highlight md:text-right">{last && last.actual===undefined?'Observation missing':count?'Observation available':'Awaiting observation'}</strong>
      <div className="col-span-2 md:col-span-3 md:col-start-1 md:row-start-2 max-md:row-start-3 flex flex-wrap justify-between gap-1 text-support md:pr-28">
        <span>{sessionSource(session)}　/　{stamp(latest.time)} UTC</span>
        {waiting && <span>Awaiting observation · {waiting}</span>}
      </div>
      <button className={secondary+' justify-self-end md:col-start-3 md:row-start-2'} onClick={showDetails}>Details</button>
    </section>
    <section className={panel+' my-4 flex flex-wrap gap-3 items-center p-3 md:p-4'}>
      <div className="w-full md:w-60"><strong className="text-highlight mr-5 text-base">{review!==undefined?'Review':running?'Playing':status[0]!.toUpperCase()+status.slice(1)}</strong>{count} / {total} observed
        <progress aria-label="Observed hours" className="activity-progress block mt-2" max={total} value={count}/></div>
      <span className="max-lg:hidden text-support ml-6">{sessionSource(session)}　/　{intervalMs/1000} seconds per hour</span>
      <div className="ml-auto flex flex-wrap gap-2">
        {previous && <button className={secondary} onClick={()=>move(-1)}>Previous</button>}
        {(running || status==='paused' || review!==undefined) && <button className="button-primary sm:min-w-24" onClick={toggle}>{running?'Pause':status==='paused'?'Resume':'Latest'}</button>}
        {advance && <button className={secondary} onClick={()=>move(1)}>Next hour</button>}
        {status==='failed' && <button className="button-primary" onClick={()=>{setReview(undefined);dispatch({type:'retry'})}}>Retry</button>}
      </div>
    </section>
    {session.error && <p role="alert">{session.error}</p>}
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2.1fr_1fr]">
      <TrafficLines points={points} total={total}/>
      <section aria-live="polite" className={panel+' p-5 grid gap-3 lg:gap-6'}>
        <h2 className="text-subtitle">Last observed hour</h2>
        <p className="text-support">{last?stamp(last.time)+' UTC':'Awaiting first observation'}</p>
        {['Prediction','Actual','Absolute error'].map((label,i)=><div key={label} className="flex flex-wrap justify-between items-center">
          <span className="text-support">{label}</span><strong className={'text-subtitle '+(!i?'text-highlight':'')}>{value([last?.predicted,last?.actual,last?.error===undefined?undefined:Math.abs(last.error)][i])}</strong>
        </div>)}
        <p className="border-t border-divider pt-5 text-highlight max-lg:hidden">{!last?'Actuals appear after the hour closes.':last.error===undefined?'Observation missing':last.error===0?'Exact prediction':(last.error>0?'Above':'Below')+' actual by '+value(Math.abs(last.error))}</p>
      </section>
    </div>
    <section className="mt-4 rounded-card border border-highlight/30 bg-selected p-5 flex flex-wrap gap-3 justify-between items-center">
      <div><strong className="text-highlight">Forecast　/　{stamp(latest.time)} UTC</strong>
        <p className="text-metric my-2">{value(latest.predicted)}</p>
        <p className="text-support">{waiting?source.csv && status==='waiting'?'Actual pending · Update CSV in Playground':'Actual pending until '+waiting:latest.actual===undefined?'Observation missing':'Actual '+value(latest.actual)}</p></div>
      <div className="max-lg:hidden">Model　/　{model}<p className="text-support mt-3">Each point covers one hour of traffic.</p></div>
      <button className={secondary+' max-lg:hidden'} onClick={showDetails}>Chart index</button>
    </section>
    <footer className="flex gap-3 mt-10 flex-wrap">
      <button className={secondary+' sm:min-w-52'} onClick={()=>explain(points.length-1)}>Explain forecast</button>
      <button className={secondary+' sm:min-w-44'} disabled={review!==undefined} onClick={reservation}>Reservation</button>
      <a className={secondary} href="#model-evaluation">Model Evaluation</a>
    </footer>
    <Dialog ref={details} aria-label="Chart index" className="panel m-auto w-[min(38rem,95%)]">
      <div className="flex items-center justify-between"><h2 className="text-subtitle">Chart index · MB</h2><button className={secondary} onClick={()=>details.current?.close()}>Close</button></div>
      <p className="my-4">MAE {value(mae)}　/　RMSE {value(rmse)}　/　{count} evaluated</p>
      <table className="w-full text-right text-caption max-sm:text-label">
        <thead><tr>{['UTC','Prediction','Actual','Abs. error'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{points.slice().reverse().map(p=><tr className="border-t border-divider" key={p.time}>
          <td className="py-3">{stamp(p.time)}</td><td>{mb(p.predicted)}</td>
          <td>{p.pending?'Pending':p.actual===undefined?'Missing':mb(p.actual)}</td>
          <td>{p.error===undefined?'—':mb(Math.abs(p.error))}</td>
        </tr>)}</tbody>
      </table>
    </Dialog>
  </div>
}
