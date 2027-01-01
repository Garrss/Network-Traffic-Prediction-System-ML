import {sessionModel,sessionSource} from '../../automation/application/context'
import { ExplanationPanel } from '../../playground/presentation/ExplanationPanel'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/app/DashboardLayout'
import { Dialog } from '@/app/Dialog'
import type { Session } from '../../automation/domain/session'
import { useSession } from '../../automation/presentation/SessionProvider'
import { describesMethod, type Explanation } from '../../playground/application/explanation'
import { describe } from '../../playground/presentation/ExplanationPanel'
import { inferHistorical } from '../../playground/infrastructure/inference'
import type { HourlyForecast } from '../domain/forecast'
import { mb, panel, secondary, stamp } from './ReplayResults'

const signed=(n:number)=>(n>0?'+':n<0?'−':'')+mb(Math.abs(n))
const card=panel+' p-4 sm:p-6 min-w-0'
const line='flex flex-wrap justify-between gap-2 text-caption'
const method=(source:string)=>source==='XGBoost'?'TreeSHAP':'Integrated Gradients'

export function DynamicExplanation({session,initial,back,menu}:{
  session:Session;initial:'latest'|number;back:()=>void;menu:()=>void
}) {
  const {dispatch}=useSession()
  const {history,status,total,intervalMs,source}=session
  const [selected,select]=useState(initial)
  const last=history.length-1
  const index=selected==='latest'?last:selected
  const row=history[index]!
  const running=status==='running'
  const paused=status==='paused'
  const model=sessionModel(session,row)
  const target=Date.parse(row.hourStart)
  const heading=useRef<HTMLHeadingElement>(null)
  const canNext=index<last || ((running||paused) && history.length<total)
  function pause(){
    if(running) dispatch({type:'pause',now:Date.now()})
    select(index)
  }
  function toggle(){
    if(running) pause()
    else {
      select('latest')
      if(paused) dispatch({type:'resume',now:Date.now()})
    }
  }
  function move(dir:number){
    if(dir<0 && !index || dir>0 && !canNext) return
    pause()
    if(index+dir<=last) select(index+dir)
    else {
      select('latest')
      dispatch({type:'step',now:Date.now()})
    }
  }
  useEffect(()=>{
    window.scrollTo(0,0)
    heading.current?.focus()
  },[])
  useEffect(()=>{
    if(selected!=='latest' && running) dispatch({type:'pause',now:Date.now()})
  },[selected,running,dispatch])
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.repeat || document.querySelector('dialog[open]')) return
      if(e.key==='Escape') back()
      else if(e.key==='ArrowLeft') move(-1)
      else if(e.key==='ArrowRight') move(1)
      else if(e.key===' ' && !(e.target instanceof Element && e.target.closest('button,a'))) toggle()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  return <>
    <header data-explanation className="flex min-h-19 items-center gap-4 border-b border-divider">
      <Brand/><span className="text-caption text-support max-md:hidden ml-10">Traffic Forecast　 /　 {sessionSource(session)}</span>
      <button className={secondary+' ml-auto'} onClick={menu}>Demo index</button>
    </header>
    <div className="flex flex-wrap items-center gap-3 py-6">
      <div className="mr-auto">
        <h1 tabIndex={-1} ref={heading} className="text-display tracking-tight max-sm:text-[1.6rem]">Why this forecast?</h1>
        <p className="text-caption text-support" role="status">Institution {row.institutionId}　 /　 {stamp(target)} UTC</p>
      </div>
      <strong className="text-highlight sm:mr-3">{model}</strong>
      <button className={secondary} onClick={back}>Dashboard</button>
    </div>
    <section className={panel+' flex flex-wrap gap-4 items-center px-4 sm:px-6 py-4 mb-4'}>
      <div className="w-full sm:w-64">
        <div className={line}><strong className="text-highlight capitalize">{running?'Playing':status}</strong>{index+1} / {total} targets</div>
        <progress className="activity-progress h-1 w-full mt-2" aria-label="Selected target" value={index+1} max={total}/>
      </div>
      <span className="text-caption text-support mr-auto lg:ml-12">Hourly forecast　 /　 {intervalMs/1000}s demo</span>
      <div className="flex gap-2 flex-wrap">
        {index>0 && <button className={secondary} onClick={()=>move(-1)}>Previous hour</button>}
        {(running||paused||index<last) && <button className="button-primary min-w-24" onClick={toggle}>{running?'Pause':paused?'Resume':'Latest'}</button>}
        <button className={secondary} disabled={!canNext} onClick={()=>move(1)}>Next hour</button>
      </div>
    </section>
    {status==='failed' && <p role="alert">{session.error} <button className={secondary} onClick={()=>{select('latest');dispatch({type:'retry'})}}>Retry forecast</button></p>}
    {row.csvResult?<CsvEffects key={target} row={row} pause={pause}/>:<Attribution key={[row.institutionId,target,model,row.predictedBytes].join('/')} row={row}
      prior={history[index-1]?.predictedBytes} saved={source.saved} model={model} pause={pause}/>}
  </>
}

async function loadEffects(row:HourlyForecast,model:string,saved:boolean,signal:AbortSignal) {
  if(saved) {
    const {localExplanation}=await import('../../playground/application/localExplanation')
    signal.throwIfAborted()
    return localExplanation(row,model==='Fusion 50/50')
  }
  const result=await inferHistorical({id:row.institutionId,target:Date.parse(row.hourStart),rows:[]},
    model==='XGBoost Fallback'?'Auto':model==='XGBoost'?'XGBoost':'Fusion 50/50',signal)
  const e=result.explanation
  if(!e || result.model!==model || Math.abs(result.bytes-row.predictedBytes)>1 ||
    Math.abs(result.bytes-e.changeBytes-row.previousBytes)>1 || Math.abs(result.xgb-row.xgbBytes)>1 ||
    (model==='Fusion 50/50' && Math.abs(result.lstm!-row.lstmBytes!)>1)) throw Error('Forecast mismatch')
  return e
}

function Attribution({row,model,prior,saved,pause}:{
  row:HourlyForecast;model:string;prior?:number;saved:boolean;pause:()=>void
}){
  const [result,setResult]=useState<Explanation|null>()
  const [attempt,retry]=useState(0)
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    const timeout=window.setTimeout(()=>{controller.abort();setResult(null)},12000)
    loadEffects(row,model,saved,signal).then(e=>{if(!signal.aborted)setResult(e)})
      .catch(()=>{if(!signal.aborted)setResult(null)})
      .finally(()=>window.clearTimeout(timeout))
    return ()=>{controller.abort();window.clearTimeout(timeout)}
  },[row,model,saved,attempt])
  const time=stamp(Date.parse(row.hourStart))+' UTC'
  const ranked=result?.factors.slice().sort((a,b)=>Math.abs(b.contributionBytes)-Math.abs(a.contributionBytes))??[]
  const top=ranked.slice(0,3)
  const largest=top[0]
  const sum=top.reduce((n,f)=>n+f.contributionBytes,0)
  const sources=[...new Set(top.map(f=>method(f.source)))]
  const change=row.predictedBytes-row.previousBytes
  const [expanded,expand]=useState(false)
  return <div className="grid gap-4 lg:grid-cols-[1.62fr_1fr] tabular-nums">
    <section className={card+' lg:min-h-[28.5rem] wrap-anywhere'} aria-label="Feature contributions">
      {!result || !largest ? result===undefined ?
        <div role="status" aria-busy="true">Loading explanation…<div className="mt-6 h-2 bg-main/10 motion-safe:animate-pulse"/></div> :
        <div role="alert"><h2 className="text-subtitle">Explanation unavailable</h2>
          <p className="my-4 text-support">We couldn’t verify the effects for this forecast. Your prediction is still available.</p>
          <button className={secondary} onClick={()=>{pause();setResult(undefined);retry(n=>n+1)}}>Retry explanation</button></div> : <>
        <div className="flex justify-between"><h2 className="text-[1.375rem] font-bold">Top weighted effects</h2><span className="text-caption text-support">MB</span></div>
        <p className="mt-1 text-caption text-support">Top 3 of {ranked.length}　 /　 {sources.length===1?'All three from '+sources[0]:sources.join(' + ')}</p>
        <div className="grid grid-cols-3 mt-5 mb-3 text-caption text-support"><span>Lower</span><span className="text-center">0</span><span className="text-right text-highlight">Higher</span></div>
        <ol>{(expanded?ranked:top).map((f,i)=>{
          const n=f.contributionBytes
          return <li key={i} className="mb-8">
            <div className={line}><span>{describe(f)} <span className={expanded?'text-support':'sr-only'}> · {method(f.source)}</span></span>
              <strong className={n>0?'text-highlight':''}>{signed(n)}</strong></div>
            <div className="relative my-3 h-2 rounded-full bg-main/15" aria-hidden="true">
              <span className="absolute left-1/2 -top-1 h-4 w-px bg-main/60"/>
              <span className={'absolute h-full rounded-sm '+(n<0?'right-1/2 bg-main/90':'left-1/2 bg-prediction')}
                style={{width:50*Math.abs(n)/(Math.abs(largest.contributionBytes)||1)+'%'}}/>
            </div>
          </li>
        })}</ol>
        <button className="text-caption text-highlight cursor-pointer min-h-touch" aria-expanded={expanded}
          onClick={()=>{pause();expand(!expanded)}}>{expanded?'Show top three':'Inspect all '+ranked.length+' effects'}</button>
        <p className="text-caption text-support">Effects describe model behavior. They do not establish causation.</p>
      </>}
    </section>
    <aside className={card+' flex flex-col gap-5 lg:self-start lg:sticky lg:top-4 lg:min-h-[28.5rem]'}>
      <div><p className="text-caption">Forecast　 /　 {time.split(' · ')[1]}</p>
        <p className="text-display text-highlight wrap-anywhere">{mb(row.predictedBytes)} MB</p></div>
      <dl className="grid gap-3 border-b border-divider pb-5">
        {Object.entries({'Vs previous forecast':prior===undefined?'First target':signed(row.predictedBytes-prior)+' MB',
          'Last observed':mb(row.previousBytes)+' MB','Vs last observed':signed(change)+' MB'}).map(([label,value])=>
          <div key={label} className={line}><dt className="text-support">{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {result && largest && <>
        <div><strong>Largest effect</strong><p className="mt-2 text-caption">{describe(largest)} contributed {signed(largest.contributionBytes)} MB. Other effects also shape the result.</p></div>
        <button className={secondary+' mt-auto'} onClick={()=>{pause();dialog.current?.showModal()}}>How it adds up</button>
        <Dialog ref={dialog} aria-label="How it adds up" className="panel m-auto w-[min(40rem,94%)] border border-divider">
          <p className="text-label text-highlight">HISTORICAL　/　ATTRIBUTION</p>
          <h2 className="text-title my-3">How it adds up</h2>
          <p className="text-support text-caption">{time}　 /　 Decimal MB</p>
          <dl className="my-5">{Object.entries({'Last observed':mb(row.previousBytes),'Three largest effects':signed(sum),
            'Other effects + adjustments':signed(change-sum),'Net change':signed(change),'Forecast':mb(row.predictedBytes)}).map(([label,value])=>
            <div key={label} className={line+' border-b border-divider py-3'}><dt className="text-support">{label}</dt><dd className={label==="Forecast"?"text-highlight":""}>{value}</dd></div>)}</dl>
          <p className="text-caption">{describesMethod(result)}</p>
          {saved && <p className="mt-3 text-caption text-support">Local demo · TreeSHAP uses available inputs from the preceding 24 hours as background. {result.lstmWeight>0 && 'Integrated Gradients uses the 24-hour mean as reference.'}</p>}
          <details className="my-5 text-caption text-support"><summary className="cursor-pointer">Other inputs and adjustments · rounding may affect totals</summary>
            <p>Remaining inputs {signed(change-sum-result.referenceCorrectionBytes-result.floorAdjustmentBytes-result.numericalErrorBytes)} MB</p>
            <p>Reference correction {signed(result.referenceCorrectionBytes)} MB</p>
            <p>Zero floor {signed(result.floorAdjustmentBytes)} MB</p>
            <p>Numerical residual {signed(result.numericalErrorBytes)} MB</p></details>
          <button className="button-primary w-full mt-5" onClick={()=>dialog.current?.close()}>Back to paused view</button>
        </Dialog>
      </>}
    </aside>
  </div>
}

function CsvEffects({row,pause}:{row:HourlyForecast;pause:()=>void}){
  const [view,setView]=useState<'forecast'|'all'|'calculation'>('forecast')
  return <div className="grid gap-4">
    <strong role="status" className="text-highlight">Local CSV · {mb(row.predictedBytes)} MB · {row.csvResult!.model}</strong>
    <ExplanationPanel result={row.csvResult!} view={view} onView={v=>{pause();setView(v)}} unit="MB" value={n=>mb(n)+' MB'} effectValue={mb}/>
    {view==='all' && <button className={secondary} onClick={()=>setView('forecast')}>Show top tests</button>}
  </div>
}
