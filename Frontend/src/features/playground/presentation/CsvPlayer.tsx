import { ExplanationPanel } from './ExplanationPanel'
import { useEffect, useRef, useState } from 'react'
import { Countdown } from '@/app/Feedback'
import { mb, panel, secondary, stamp } from '../../forecast/presentation/ReplayResults'
import { HOUR, readCSV, type Input, type Model } from '../application/input'
import { appendObservations, firstTarget, windowFor } from '../application/csvReplay'
import type { Prediction } from '../application/run'
import { useSession } from '../../automation/presentation/SessionProvider'
import { PredictionResult } from './PredictionResult'

type Result = Prediction & {target:number}

export function CsvPlayer({input,choice,single,back,save}:{
  input:Input;choice:Model;single:boolean;back:()=>void;save:(input:Input,name:string)=>void
}) {
  const {session,dispatch}=useSession()
  const [one,setOne]=useState<Result>()
  const [attempt,retry]=useState(0)
  const [error,setError]=useState('')
  const [reading,setReading]=useState(false)
  const [effects,setEffects]=useState<'forecast'|'all'|'calculation'>('forecast')
  const [details,setDetails]=useState<Result|undefined>(()=>{
    if(single || !window.location.hash.startsWith('#prediction-playground?replay')) return
    const target=Number(new URLSearchParams(window.location.hash.split('?')[1]).get('target')??NaN)
    const row=session?.history.find(r=>Date.parse(r.hourStart)===target)
    return row?.csvResult?{...row.csvResult,target}:undefined
  })
  const file=useRef<HTMLInputElement>(null)
  const active=!single && session?.source.csv ? session : null
  const rows:Result[]=active?.history.map(r=>({...r.csvResult!,target:Date.parse(r.hourStart)}))??[]
  const latest=single?one:rows.at(-1)
  const state=active?.status??(error?'failed':'processing')
  const playing=state==='running'
  const deadline=active?.deadline??0

  useEffect(()=>{
    if(!single && session) return
    let current=true
    const target=single?input.target:firstTarget(input)
    import('../application/csvForecast').then(({csvForecast})=>{
      if(!current) return
      const first=csvForecast(input,target,choice)
      if(single) return setOne({...first.csvResult!,target})
      dispatch({type:'start',institution:input.id,target,intervalMs:5000,now:Date.now(),
        source:{saved:true,csv:{input,choice},xgbOnly:choice==='XGBoost',series:new Map([[target,first]]),
          catalogue:{institutions:[Number(input.id)],hours:[first.hourStart]}}})
    }).catch(err=>{if(current)setError(err.message)})
    return ()=>{current=false}
  },[single,input,choice,!!session,attempt,dispatch])

  function toggle(){
    if(playing || state==='paused') dispatch({type:playing?'pause':'resume',now:Date.now()})
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(e.key!==' ' || e.repeat || e.defaultPrevented || details || single ||
        (e.target instanceof Element && e.target.closest('button,input,a,select,textarea'))) return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  })

  async function update(f:File) {
    setReading(true)
    setError('')
    try {
      const merged=appendObservations(input,await readCSV(f))
      if(!file.current) return
      save(merged,f.name)
      if(active) dispatch({type:'extend',session:active,input:merged,now:Date.now()})
    } catch(err) {setError((err as Error).message)}
    finally {setReading(false)}
  }

  const actual=new Map(active?.history.filter(r=>Number.isFinite(r.observedBytes)).map(r=>[Date.parse(r.hourStart),r.observedBytes]))
  const selected=details??latest
  if(selected && (details || single)) return <>
    {details && <button className={secondary+' mb-4'} onClick={()=>setDetails(undefined)}>Back to replay</button>}
    <PredictionResult key={selected.target} result={selected} input={windowFor(input,selected.target)}
    csv actual={actual.get(selected.target)} unit="MB" onNew={single?back:()=>setDetails(undefined)}/>
  </>
  const total=(input.target-firstTarget(input))/HOUR+1
  return <div className="grid gap-4">
    <section className={panel+' p-5 flex flex-wrap gap-4 items-center justify-between'}>
      <div>
        <h2 className="text-subtitle">{single?'Single Prediction':'Local CSV Replay'}</h2>
        <p className="text-support mt-2">Institution {input.id} · {choice} · {single?'One hour':rows.length+' / '+total+' targets'}</p>
      </div>
      <strong className="text-highlight">{state==='waiting'?'Waiting for data':state==='failed'?'Prediction failed':
        state==='paused'?'Paused':state==='cancelled'?'Cancelled':!latest || state==='processing'?'Running inference…':<Countdown deadline={new Date(deadline).toISOString()}/>}</strong>
      <div className="flex flex-wrap gap-2">
        {active && <a className={secondary} href="#traffic-forecast">Traffic Forecast</a>}
        {!single && (playing||state==='paused') && <button className="button-primary" onClick={toggle}>{playing?'Pause':'Resume'}</button>}
        {state==='failed' && <button className="button-primary" onClick={()=>{setError('');if(active)dispatch({type:'retry'});else retry(n=>n+1)}}>Retry</button>}
        <button className={secondary} disabled={reading} onClick={()=>{if(active){dispatch({type:'cancel'});dispatch({type:'clear'})}back()}}>{playing?'Cancel':'Back to validation'}</button>
      </div>
    </section>
    {latest && <>
      <section className="rounded-panel p-5 bg-selected border border-highlight/30">
        <div role="status" aria-atomic="true">
          <strong className="text-highlight">Latest forecast　/　{stamp(latest.target)} UTC</strong>
          <p className="text-display my-2">{mb(latest.bytes)} MB</p>
          <p>{latest.model} · Actual pending</p>
        </div>
        <button className={secondary+' mt-4'} onClick={()=>{if(playing)toggle();setDetails(latest)}}>View prediction result</button>
        <details className="mt-3">
          <summary className="cursor-pointer min-h-touch text-highlight">CSV sensitivity · Follow latest forecast</summary>
          <p role="status" className="text-caption mb-2">{stamp(latest.target)} UTC · {latest.model} · Local tests</p>
          <ExplanationPanel view={effects} onView={setEffects} result={latest} unit="MB" value={n=>mb(n)+' MB'} effectValue={mb}/>
          {effects==='all' && <button className={secondary} onClick={()=>setEffects('forecast')}>Show top tests</button>}
        </details>
      </section>
      <section className={panel+' p-4'}>
        <h2 className="text-subtitle mb-3">Hourly results · MB</h2>
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-right text-caption max-sm:text-label tabular-nums">
            <thead><tr>{['UTC','Forecast','Actual','Abs. error'].map(t=><th key={t}>{t}</th>)}</tr></thead>
            <tbody>{rows.slice().reverse().map(r=>{
              const observed=actual.get(r.target)
              return <tr className="border-t border-divider" key={r.target}>
                <td><button className="min-h-touch cursor-pointer underline underline-offset-4" onClick={()=>{if(playing)toggle();setDetails(r)}}>{stamp(r.target)}</button></td><td className="text-highlight">{mb(r.bytes)}</td>
                <td>{observed===undefined?'Pending':mb(observed)}</td>
                <td>{observed===undefined?'—':mb(Math.abs(r.bytes-observed))}</td>
              </tr>
            })}</tbody>
          </table>
        </div>
      </section>
    </>}
    {state==='waiting' && <section className={panel+' p-5'}>
      <h2 className="text-subtitle">Updated CSV</h2>
      <p className="my-3 text-support">Add observations from {stamp(input.target)} UTC for institution {input.id}. Overlapping rows must match. Forecasts never replace observations.</p>
      <input hidden ref={file} type="file" accept=".csv" aria-label="Updated CSV" onChange={e=>{
        const f=e.target.files?.[0]; e.target.value=''; if(f)void update(f)
      }}/>
      <button className="button-primary" disabled={reading} onClick={()=>file.current?.click()}>{reading?'Validating…':'Choose updated CSV'}</button>
    </section>}
    {(error||active?.error) && <p className="text-danger" role="alert">{error||active?.error}</p>}
  </div>
}
