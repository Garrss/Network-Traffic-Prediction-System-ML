import { sessionModel } from '../application/context'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/app/DashboardLayout'
import { comparison } from '../../forecast/application/comparison'
import { secondary } from '../../forecast/presentation/ReplayResults'
import type { Session } from '../domain/session'
import { ScheduleStatus } from './ScheduleStatus'
import { useSession } from './SessionProvider'

export function ReplayRecovery({session,back,menu,cancel}:{
  session:Session;back:()=>void;menu:()=>void;cancel:()=>void
}) {
  const {dispatch}=useSession()
  const [away,setAway]=useState<Session>()
  const [sync,setSync]=useState(false)
  const [online,setOnline]=useState(navigator.onLine)
  const heading=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    heading.current?.focus()
    window.scrollTo(0,0)
  },[])
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.key==='Escape' && !document.querySelector('dialog[open]')) back()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[back])
  useEffect(()=>{
    const connection=()=>setOnline(navigator.onLine)
    window.addEventListener('online',connection)
    window.addEventListener('offline',connection)
    return ()=>{
      window.removeEventListener('online',connection)
      window.removeEventListener('offline',connection)
    }
  },[])
  useEffect(()=>{
    if(!sync) return
    const frame=requestAnimationFrame(()=>{setAway(undefined);setSync(false)})
    return ()=>cancelAnimationFrame(frame)
  },[sync])
  const current=away??session
  const {history,total,target,status,intervalMs,source,error}=current
  const ended=status==='completed'||status==='cancelled'
  const {points,count}=comparison(current)
  const unavailable=!source.saved && !online && status==='failed'
  const next=ended || history.length===total?undefined:target+(history.length?3600000:0)
  const failed=status==='failed'
  const waiting=failed && error?.startsWith('No historical forecast')
  return <div data-recovery ref={heading} tabIndex={-1}>
    <header className="flex min-h-19 items-center gap-3 border-b border-divider">
      <Brand/><span className="ml-10 text-caption text-support max-md:hidden">Traffic Forecast　/　Automatic prediction</span>
      <button className={secondary+' ml-auto'} onClick={menu}>Demo index</button>
    </header>
    <ScheduleStatus phase={sync?'sync':away?'away':unavailable?'offline':'live'} snapshot={{
      institution:current.institution,csv:!!source.csv,status:waiting?'waiting':status,total,elapsed:history.length,forecasts:history.length,
      observations:count,missing:points.filter(p=>!p.pending && p.actual===undefined).length,skipped:0,target:next,
      policy:sessionModel(current)+(source.xgbOnly?' · 1%':' · 5%'),interval:intervalMs/1000,
      deadline:new Date(current.deadline).toISOString(),error
    }}>
      {away?<button className="button-primary" disabled={sync} onClick={()=>setSync(true)}>Return to schedule</button>:<>
        {status==='waiting' && <a className="button-primary" href="#prediction-playground?replay">Update CSV</a>}
        {failed && !unavailable && <>
          <button className="button-primary" onClick={()=>dispatch({type:'retry',once:true})}>Retry once</button>
          <button className={secondary} onClick={()=>dispatch({type:'retry',once:false})}>Resume</button>
        </>}
        {status==='running' && <button className="button-primary" onClick={()=>dispatch({type:'pause',now:Date.now()})}>Pause</button>}
        {status==='paused' && <>
          <button className="button-primary" onClick={()=>dispatch({type:'resume',now:Date.now()})}>Resume</button>
          <button className={secondary} onClick={()=>dispatch({type:'step',now:Date.now()})}>Run one hour</button>
        </>}
        {!ended && <button className={secondary} onClick={()=>setAway(session)}>Leave schedule</button>}
        {status!=='processing' && <button className={secondary} onClick={cancel}>{ended?'Exit demo':'Cancel demo'}</button>}
      </>}
    </ScheduleStatus>
    <footer className="mt-8 flex flex-wrap items-center justify-between gap-3">
      <p className="text-caption text-support">In-tab replay　/　Keep this tab open　/　All times UTC</p>
      <button className={secondary} onClick={back}>Dashboard</button>
    </footer>
  </div>
}
