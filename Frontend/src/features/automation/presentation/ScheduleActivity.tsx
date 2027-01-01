import {sessionModel,sessionSource} from '../application/context'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/app/DashboardLayout'
import { Countdown } from '@/app/Feedback'
import { HOUR } from '../../forecast/application/replay'
import { mb, panel, secondary, stamp } from '../../forecast/presentation/ReplayResults'
import type { Session } from '../domain/session'
import { useSession } from './SessionProvider'

type Props = {
  session: Session
  back: () => void
  compare: () => void
  recovery: () => void
  history: () => void
  inspect: (i:number) => void
}

export function ScheduleActivity({session,back,compare,recovery,history,inspect}:Props) {
  const {dispatch}=useSession()
  const {status, target, total, intervalMs, source, institution, updatedAt}=session
  const count=session.history.length
  const latest=session.history.at(-1)
  const checking=status==='processing'
  const failed=status==='failed'
  const ended=status==='completed' || status==='cancelled'
  const final=count===total
  const next=target+(latest && !ended && !final ? HOUR : 0)
  const [fresh,setFresh]=useState(()=>updatedAt+1500>Date.now())
  const title=useRef<HTMLHeadingElement>(null)

  useEffect(()=>{
    title.current?.focus()
    window.scrollTo(0,0)
  },[])
  useEffect(()=>{
    const remaining=updatedAt+1500-Date.now()
    setFresh(remaining>0)
    const timer=window.setTimeout(()=>setFresh(false),Math.max(0,remaining))
    return ()=>window.clearTimeout(timer)
  },[updatedAt])

  function replay() {
    dispatch({type:'clear'})
    dispatch({type:'start',source,institution,target:session.history.length ? Date.parse(session.history[0]!.hourStart) : target,
      hours:session.duration,intervalMs,now:Date.now()})
  }

  const headline=failed?'Forecast failed':checking?'Checking for a new forecast':
    ended?status==='completed'?'Schedule complete':'Schedule cancelled':
    fresh && latest?'New forecast ready':'Latest forecast'
  return <div data-schedule-activity className="text-caption">
    <header className="flex min-h-19 items-center gap-4 border-b border-divider">
      <Brand/>
      <span className="text-support max-md:hidden lg:ml-10">Traffic Forecast　/　Schedule activity</span>
      <button className={secondary+' ml-auto sm:min-w-28'} onClick={history}>Demo index</button>
    </header>
    <div className="flex justify-between items-center gap-2 mt-5">
      <h1 ref={title} tabIndex={-1} className="text-display max-sm:text-[1.5rem]">Schedule activity</h1>
      <strong className="text-highlight"><span className="max-md:hidden">{sessionSource(session)}</span><span className="md:hidden">Replay</span></strong>
    </div>
    <p className="text-support mt-2 mb-4">Institution {institution}　/　{sessionModel(session)}　/　{source.xgbOnly?'1%':'5%'} limit</p>
    <div className="grid grid-cols-1 gap-4">
      <section className={panel+' p-4 md:p-5 md:min-h-41 max-md:min-h-64'}>
        <div className="flex justify-between items-center">
          <strong className="capitalize text-base text-highlight">{status}</strong>
          <span className="text-support">{intervalMs===5000?'5s demo':intervalMs===60000?'1 minute':'1 hour'}</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-[30%_1fr_auto] gap-y-6 items-center mt-2">
          <div>
            <div className="font-bold text-3xl md:text-4xl [&_[role=timer]]:text-inherit [&_[role=timer]]:[font:inherit]">
              {status==='running'?<Countdown deadline={new Date(session.deadline).toISOString()} prefix=""/>:
                checking?<span className="text-xl md:text-2xl motion-safe:animate-pulse">Checking…</span>:count+' / '+total}
            </div>
            <p className="text-support mt-3">{checking?'Waiting for a result':status==='running'?final?'Until final observation':'Until next run':'Hours processed'}</p>
          </div>
          <div className="max-md:text-right">
            <p className="text-support">{ended?'Last target':checking||failed?'Current target':final?'Final target':'Next target'}</p>
            <strong className="block mt-2 md:text-base">{ended&&!count?'—':stamp(next)+' UTC'}</strong>
          </div>
          {status==='waiting'?<a className="button-primary max-md:col-span-2" href="#prediction-playground?replay">Update CSV</a>:!checking && <button className="button-primary max-md:col-span-2 md:min-w-44" onClick={()=>{
            if(ended) replay()
            else if(failed) dispatch({type:'retry'})
            else dispatch({type:status==='running'?'pause':'resume',now:Date.now()})
          }}>{ended?'Replay':failed?'Retry':status==='running'?'Pause':'Resume'}</button>}
        </div>
        <p className="md:hidden text-support mt-4">One hour per run.</p>
      </section>
      <section className={panel+' p-4 md:p-5 grid gap-5'}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold">Schedule progress</h2>
          <strong className="text-highlight text-subtitle">{Math.round(count/total*100)}%</strong>
        </div>
        <progress className="activity-progress h-2" aria-label="Processed hours" value={count} max={total}/>
        <div className="flex justify-between flex-wrap gap-1 max-sm:text-label">
          <span>Processed　{count}/{total}</span><span>Forecasts　{count}</span><span>Skipped　0</span>
        </div>
      </section>
      <section className={panel+' p-4 md:p-5 flex items-center justify-between gap-3 '+(failed?'border-danger/60':!checking && (ended||fresh&&latest)?'bg-selected border-highlight/30':'')}>
        <div>
          <span role="status" className="sr-only">{headline!=='Latest forecast' ? headline+' · '+stamp(checking||failed?next:target)+' UTC'+(latest && !checking && !failed?' · '+mb(latest.predictedBytes)+' MB':'') : ''}</span>
          <h2 className={'text-base font-bold '+(failed?'text-danger':'text-highlight')}>{headline}</h2>
          {failed && <p className="mt-2">{session.error}</p>}
          <p className="text-support mt-3">{latest?stamp(target)+' UTC　·　'+mb(latest.predictedBytes)+' MB':'No forecasts yet'}</p>
        </div>
        <button disabled={!latest} className={secondary+' max-md:hidden min-w-40'} onClick={()=>inspect(count-1)}>View forecast</button>
      </section>
      <section className={panel+' p-4 md:px-5'}>
        <div className="flex justify-between items-center"><h2 className="text-base font-bold">Recent activity</h2>UTC</div>
        {session.history.slice(-4).reverse().map((row,i)=><button key={row.hourStart} onClick={()=>inspect(count-1-i)}
          className={'grid w-full grid-cols-[1fr_auto_1fr] items-center cursor-pointer min-h-10 lg:min-h-8 hover:bg-input max-sm:text-label '+(i>=2?'lg:hidden':'')}>
          <span className="text-left text-support">{stamp(Date.parse(row.hourStart))}</span>Forecast
          <strong className={'text-right '+(!i?'text-highlight':'')}>{mb(row.predictedBytes)} MB</strong>
        </button>)}
        {!count && <p className="mt-3 text-support">Resume to start the first hour.</p>}
      </section>
    </div>
    <footer className="mt-4 grid grid-cols-2 gap-y-5">
      <button className={secondary+' justify-self-start sm:min-w-36'} disabled={!latest} onClick={compare}>Compare</button>
      <button className={secondary+' justify-self-end sm:min-w-36'} onClick={back}>Dashboard</button>
      <button className={secondary+' col-start-2 justify-self-end sm:min-w-32'} onClick={recovery}>Recovery</button>
    </footer>
  </div>
}
