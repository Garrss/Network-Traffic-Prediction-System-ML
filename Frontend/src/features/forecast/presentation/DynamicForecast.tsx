import {sessionModel,sessionSource,playgroundLink} from '../../automation/application/context'
import { ReplayRecovery } from '../../automation/presentation/ReplayRecovery'
import { replayMargin } from '../../bandwidth/application/reservation'
import { DynamicExplanation } from './DynamicExplanation'
import { ScheduleActivity } from '../../automation/presentation/ScheduleActivity'
import { PredictionActual } from './PredictionActual'
import { comparison } from '../application/comparison'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Brand, Navigation } from '@/app/DashboardLayout'
import { pages } from '@/app/navigation'
import { ConfirmDialog, Dialog } from '@/app/Dialog'
import { Countdown } from '@/app/Feedback'
import { RecoveryPanel } from '@/app/PageState'
import type { Session } from '../../automation/domain/session'
import { useSession } from '../../automation/presentation/SessionProvider'
import { HOUR } from '../application/replay'
import { Progress, clock, day, mb, panel, ReplayChart, reserved, ResultsTable, secondary, stamp } from './ReplayResults'

type View = 'Activity' | 'Compare' | 'Dashboard' | 'Hour details'

export function DynamicForecast({session,exit}: {session: Session; exit:(setup:boolean)=>void}) {
  const {dispatch} = useSession()
  const {history,total,target,status,institution,source,intervalMs} = session
  const count = history.length
  const latest = history.at(-1)
  const start = target - Math.max(0,count-1)*HOUR
  const end = start + (total-1)*HOUR
  const ended = status === 'completed' || status === 'cancelled'
  const next = ended || count===total ? '—' : stamp(start+count*HOUR)
  const running = status === 'running'
  const paused = status === 'paused'
  const xgb = !!source.xgbOnly
  const {margin,example} = useMemo(() => replayMargin(source,start,institution),[source,start,institution])
  const speed = intervalMs === HOUR ? '1 hour' : intervalMs === 60000 ? '1 minute' : intervalMs/1000+' seconds'
  const policy = xgb ? '1%' : '5%'
  const [recovery,setRecovery]=useState(false)
  const [activity,setActivity] = useState(false)
  const [explanation,setExplanation] = useState<number | 'latest'>()
  const [compare,setCompare] = useState(window.location.hash==='#traffic-forecast?chart' && !!latest)
  const evaluation = comparison(session)
  const [view,setView] = useState<View>('Activity')
  const [index,setIndex] = useState(0)
  const row = history[index]
  const dialog = useRef<HTMLDialogElement>(null)
  const confirm = useRef<HTMLDialogElement>(null)
  const resume = useRef(false)
  const [setup,setSetup] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)

  function open(view: View) {
    setView(view)
    dialog.current?.showModal()
  }

  function inspect(i:number) {
    if (running) dispatch({type:'pause',now:Date.now()})
    setIndex(i)
    open('Hour details')
  }

  function cancel(newSetup = false) {
    if (ended) return exit(newSetup)
    setSetup(newSetup)
    resume.current = running
    if (running) dispatch({type:'pause',now:Date.now()})
    confirm.current?.showModal()
  }

  useEffect(() => {
    window.scrollTo(0,0)
    title.current?.focus({preventScroll:true})
  },[])

  useEffect(() => {
    if (recovery || compare || activity || explanation!==undefined) return
    function key(e:KeyboardEvent) {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return
      if (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable]')) return
      if (e.key === 'ArrowRight' && paused) dispatch({type:'step',now:Date.now()})
      else if (e.key === ' ' && (paused || running) && !(e.target instanceof Element && e.target.closest('button,a')))
        dispatch({type:paused?'resume':'pause',now:Date.now()})
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return () => window.removeEventListener('keydown',key)
  },[dispatch,paused,running,compare,activity,explanation,recovery])

  const model = sessionModel(session)
  const cards = [
    ['Forecast · MB',latest ? mb(latest.predictedBytes) : '—',latest ? stamp(target) : 'Awaiting forecast'],
    ['Reserved · Mbps',latest ? reserved(latest,xgb,margin) : '—',(source.csv?.choice==='LSTM ensemble'?'Fusion policy · ':'')+policy+' limit'+(xgb?(margin===undefined?' · P99 unavailable':example?' · Demo':' · Estimated'):'')],
    ['Model',model,'Hourly forecast'],
    ['Input history',!latest || latest.lstmBytes === null ? '—' : '24 / 24 h',!latest ? 'Pending' : latest.lstmBytes === null ? 'Incomplete' : 'Complete'],
  ]
  return <div className="replay-layout mx-auto max-w-[80rem] px-4 pb-5 md:px-8 lg:px-14">
    {recovery ? <ReplayRecovery session={session} back={()=>{setRecovery(false);window.scrollTo(0,0)}} menu={()=>open('Dashboard')} cancel={()=>cancel()}/> : explanation!==undefined ? <DynamicExplanation session={session} initial={explanation} back={()=>{setExplanation(undefined);setCompare(false);setActivity(false);window.scrollTo(0,0)}} menu={()=>open('Dashboard')} /> : compare ? <PredictionActual session={session} back={()=>setCompare(false)} explain={setExplanation} reservation={()=>{window.location.hash='traffic-forecast?reservation'}} /> :
      activity ? <ScheduleActivity session={session} back={()=>{setActivity(false);window.scrollTo(0,0)}}
        compare={()=>setCompare(true)} recovery={()=>setRecovery(true)} history={()=>open('Activity')} inspect={inspect}/> : <>
    <header className="flex min-h-19 items-center gap-2 border-b border-divider py-3 max-sm:flex-wrap">
      <button className="cursor-pointer text-left min-h-touch max-[360px]:[&>div>div]:hidden" aria-label="Dashboard menu" onClick={()=>open('Dashboard')}><Brand /></button>
      <span className="ml-3 text-caption text-support max-md:hidden lg:ml-14">Traffic Forecast　 /　 Automatic prediction</span>
      <button className={secondary+' ml-auto'} disabled={!latest} onClick={()=>setCompare(true)}>Compare</button>
      {source.csv?<a href="#prediction-playground?replay" className={secondary}>CSV replay</a>:<button className={secondary+' sm:min-w-24'} onClick={()=>cancel(true)}>Setup</button>}
    </header>
    <div className="flex justify-between gap-2 pt-5 pb-2">
      <div>
        <h1 className="text-display tracking-tight max-sm:text-[clamp(1.5rem,7.25vw,1.625rem)] max-sm:leading-tight" ref={title} tabIndex={-1}>Traffic Forecast</h1>
        <p className="mt-2 text-caption text-support"><span className="max-sm:hidden">Institution </span>{institution}　/　{day(start)}{day(start)!==day(end) && '–'+day(end)} {new Date(end).getUTCFullYear()}　/　UTC</p>
      </div>
      <div className="grid justify-items-end gap-1">
        <span className="text-caption text-highlight text-right max-[360px]:text-label">{source.csv?sessionSource(session):'Historical replay'}</span>
        <button className={secondary} onClick={()=>setActivity(true)}>Activity</button>
      </div>
    </div>
    {latest && <section className="mb-3 rounded-panel border border-highlight/30 bg-selected p-4 md:hidden">
      <h2 className="text-subtitle">Forecast ready</h2>
      <p className="mt-2 text-[2rem] leading-tight font-bold text-highlight break-words">{mb(latest.predictedBytes)} MB</p>
      <p className="mt-1 text-caption">{stamp(target)}–{clock(target+HOUR)} UTC</p>
      {evaluation.count===0 && count===1 && !ended && <p className="mt-3 text-support">Actual traffic stays hidden until the target hour closes.</p>}
    </section>}
    <section className={panel+' grid items-center gap-x-5 gap-y-2 px-4 py-3 grid-cols-2 md:grid-cols-[1fr_1fr_1.45fr] lg:grid-cols-[1fr_1fr_2.7fr]'}>
      <Progress label="Forecasts generated" value={count} total={total}/>
      <Progress label="Observations received" value={evaluation.count} total={total}/>
      <div className="text-highlight md:text-right text-control">
        {running ? <Countdown prefix={count===total?'Final observation in ':'Next prediction in '} deadline={new Date(session.deadline).toISOString()} /> :
          paused ? 'Schedule paused' : status==='waiting'?'Waiting for data':'Replay '+status}
        <p className="text-caption text-support">{running ? 'Running in background' : 'Automatic runs off'}</p>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-caption text-support max-md:row-start-3 col-span-2 md:col-span-3 md:row-start-2 md:col-start-1 md:pr-28">
        <span>{sessionSource(session)} · Last updated {new Date(session.updatedAt).toISOString().slice(11,19)} UTC</span>
        <span>Next forecast target　{next}{next!=='—' && ' UTC'}</span>
      </div>
      <button className={secondary+' justify-self-end md:col-start-3 md:row-start-2'} onClick={()=>setRecovery(true)}>Recovery</button>
    </section>
    <section aria-label="Playback" className={panel+' mt-3 grid gap-3 p-4 md:grid-cols-[1fr_1fr_auto] md:items-center lg:p-5 lg:gap-10'}>
      <div className="grid gap-2">
        <div className="flex gap-2 sm:gap-8 font-bold max-md:justify-between">
          <span className="flex items-center gap-2"><span className={'size-2 rounded-full '+(running?'bg-prediction':'bg-support')} />{status[0]!.toUpperCase()+status.slice(1)}</span>
          <span className="text-highlight">{count} / {total} hours</span>
        </div>
        <div className="h-1.5 rounded-full bg-divider"><div style={{width:count/total*100+'%'}} className="h-full rounded-full bg-prediction motion-safe:transition-[width]" /></div>
        <p className="text-caption text-support">{intervalMs===5000?'5s demo':speed}　·　{policy} congestion limit</p>
      </div>
      <div className="text-control max-md:hidden">Next target　/　{next}
        <p className="mt-2 text-caption text-support max-md:hidden">{running?'Updates every '+speed:paused?'Automatic updates paused':ended?'No more updates':status==='failed'?'Update failed':'Reading forecast…'}</p>
      </div>
      <div className="flex flex-wrap gap-2 justify-end lg:min-w-72">
        {paused && <button className={secondary} onClick={()=>dispatch({type:'step',now:Date.now()})}>Run one hour</button>}
        {(paused || running) && <button className="button-primary min-w-28" onClick={()=>dispatch({type:paused?'resume':'pause',now:Date.now()})}>{paused?'Resume':'Pause'}</button>}
        {ended && <button className="button-primary" onClick={()=>exit(false)}>Exit demo</button>}
      </div>
    </section>
    {session.error && <RecoveryPanel title="Replay interrupted" retry={()=>dispatch({type:'retry'})}>{session.error}</RecoveryPanel>}
    <section aria-label="Latest prediction" className="grid grid-cols-2 md:grid-cols-4 gap-3 my-5">
      {cards.map(([label,value,note],i)=><div key={label} className={panel+(latest?' first:max-md:hidden last:max-md:col-span-2':'')+' p-3 md:p-4 first:bg-selected first:border-highlight/30'}>
        <p className="text-caption text-support">{label}</p>
        <strong className={'block mt-1 text-metric max-lg:text-[1.125rem] max-[360px]:text-base break-words lg:text-[1.75rem] '+(!i?'text-highlight':'')}>{value}</strong>
        <p className="mt-2 text-caption text-support">{note}</p>
      </div>)}
    </section>
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.8fr_1fr]">
      <ReplayChart history={history} total={total} paused={paused} start={start} inspect={inspect} />
      <section className={panel+' px-3 py-4 sm:px-5'}>
        <h2 className="text-subtitle">Latest results</h2>
        <ResultsTable session={session} inspect={inspect} margin={margin}/>
        {!count && <p className="text-support text-caption">Waiting for first prediction</p>}
        {xgb && <p className="text-label text-support">* {margin===undefined?"No pre-session P99 margin":example?'Demo P99 margin':'Estimated from earlier hours'}</p>}
      </section>
    </div>
    <footer className="mt-8">
      <p className="text-caption text-support">{source.csv?"Local CSV":"CESNET-TimeSeries24"}　/　1-hour horizon</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button className={secondary+' sm:min-w-52'} disabled={!latest} onClick={()=>setExplanation('latest')}>Explain forecast</button>
        <button className={secondary+' sm:min-w-44'} disabled={!latest} onClick={()=>{window.location.hash='traffic-forecast?reservation'}}>Reservation</button>
        <a href="#model-evaluation" className={secondary}>Replay evaluation</a>
        <button className={secondary} disabled={!latest} onClick={()=>open('Compare')}>Compare models</button>
        {!ended && <button className="cursor-pointer text-caption text-support min-h-touch sm:ml-auto" onClick={()=>cancel()}>Cancel demo</button>}
      </div>
    </footer></>}
    <Dialog ref={dialog} aria-label={view} className="panel m-auto w-[min(32rem,94%)] border border-divider">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-subtitle">{view}</h2>
        <button className={secondary} onClick={()=>dialog.current?.close()}>Close</button>
      </div>
      {view==='Dashboard' && <div onClick={()=>dialog.current?.close()}><Navigation page={pages[0]}/></div>}
      {view==='Activity' && <>
        <p>{count} / {total} forecasts · Institution {institution}</p>
        <ResultsTable full session={session} inspect={inspect} margin={margin}/>
      </>}
      {view==='Compare' && latest && <div className="grid gap-3">
        <p>{stamp(target)} UTC</p>
        <p>Fusion 50/50 · {latest.lstmBytes===null?'Unavailable':mb(latest.fusionBytes ?? latest.predictedBytes)+' MB'}</p>
        <p>XGBoost · {mb(latest.xgbBytes)} MB</p>
        <a className={secondary} href="#model-evaluation">Model Evaluation</a>
      </div>}
      {view==='Hour details' && row && <div className="grid gap-3">
        <strong className="text-highlight">Hour {index+1} · {stamp(Date.parse(row.hourStart))} UTC</strong>
        <p>{sessionModel(session,row)} · {mb(row.predictedBytes)} MB</p>
        <p>Previous hour · {mb(row.previousBytes)} MB</p>
        <p>Observed · {evaluation.points[index]?.actual !== undefined ? mb(evaluation.points[index]!.actual!)+' MB' : evaluation.points[index]?.pending ? 'Pending' : 'Missing'}</p>
        <p>Reserved · {reserved(row,xgb,margin)} Mbps{xgb?(example?' (demo)':' (estimated)'):''}</p>
        <button className={secondary} onClick={()=>{dialog.current?.close();setExplanation(index)}}>Explain forecast</button>
        <a className={secondary} href={playgroundLink(session,row)}>Open in Playground</a>
      </div>}
    </Dialog>
    <ConfirmDialog dialog={confirm} title={setup?'End replay and open setup?':'Cancel this demo?'} keep="Keep demo"
      description={setup?'This clears the current replay history.':'Results stay visible until you exit the demo.'}
      onConfirm={()=>{resume.current=false;dispatch({type:'cancel'});if(setup)exit(true)}}
      onClose={()=>{if(resume.current)dispatch({type:'resume',now:Date.now()});resume.current=false}} />
  </div>
}
