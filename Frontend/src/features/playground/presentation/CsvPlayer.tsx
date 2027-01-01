import { useEffect, useRef, useState } from 'react'
import { Countdown } from '@/app/Feedback'
import { mb, panel, secondary, stamp } from '../../forecast/presentation/ReplayResults'
import { features, HOUR, readCSV, validate, type Input, type Model } from '../application/input'
import { appendObservations, firstTarget, windowFor } from '../application/csvReplay'
import type { Prediction } from '../application/run'
import { sensitivity } from '../application/explanation'
import { PredictionResult } from './PredictionResult'

type Result = Prediction & {target:number}
type Player = 'running'|'paused'|'waiting'|'failed'|'single'

export function CsvPlayer({input,choice,single,back,save}:{
  input:Input;choice:Model;single:boolean;back:()=>void;save:(input:Input,name:string)=>void
}) {
  const [rows,setRows]=useState<Result[]>([])
  const [state,setState]=useState<Player>('running')
  const [error,setError]=useState('')
  const [reading,setReading]=useState(false)
  const [deadline,setDeadline]=useState(0)
  const [details,setDetails]=useState(false)
  const file=useRef<HTMLInputElement>(null)
  const remaining=useRef(0)
  const latest=rows.at(-1)
  const next=latest?latest.target+HOUR:single?input.target:firstTarget(input)
  const playing=state==='running'

  useEffect(()=>{
    if(!playing) return
    let active=true
    const timer=window.setTimeout(async()=>{
      try {
        const sample=windowFor(input,next)
        const check=validate(sample)
        if(check.error) throw Error(check.error)
        const {predict}=await import('../application/predict')
        if(!active) return
        const result:Result={...predict(features(sample),check.sequence,choice),target:next}
        if(!Number.isFinite(result.bytes)) throw Error('Invalid forecast. Check your input.')
        if(single) result.sensitivity=sensitivity(sample,result.bytes,s=>predict(features(s),validate(s).sequence,choice).bytes)
        if(!active) return
        setRows(old=>[...old,result])
        if(single) setState('single')
        else if(next===input.target) setState('waiting')
        else setDeadline(Date.now()+5000)
      } catch(err) {
        if(active) {setError((err as Error).message);setState('failed')}
      }
    },deadline?Math.max(0,deadline-Date.now()):50)
    return ()=>{active=false;window.clearTimeout(timer)}
  },[playing,deadline,input,next,choice,single])

  function toggle(){
    if(playing){
      remaining.current=Math.max(0,deadline-Date.now())
      setState('paused')
    } else if(state==='paused'){
      setDeadline(Date.now()+remaining.current)
      setState('running')
    }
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
      setDeadline(Date.now()+5000)
      setState('running')
    } catch(err) {setError((err as Error).message)}
    finally {setReading(false)}
  }

  if(latest && (details || single)) return <>
    {details && <button className={secondary+' mb-4'} onClick={()=>setDetails(false)}>Back to replay</button>}
    <PredictionResult result={latest} input={windowFor(input,latest.target)}
    csv unit="MB" onNew={back}/>
  </>
  const total=(input.target-firstTarget(input))/HOUR+1
  const actual=new Map(input.rows.filter(r=>latest && r[0]!<latest.target).map(r=>[r[0]!,r[1]!]))
  return <div className="grid gap-4">
    <section className={panel+' p-5 flex flex-wrap gap-4 items-center justify-between'}>
      <div>
        <h2 className="text-subtitle">{single?'Single Prediction':'Local CSV Replay'}</h2>
        <p className="text-support mt-2">Institution {input.id} · {choice} · {single?'One hour':rows.length+' / '+total+' targets'}</p>
      </div>
      <strong className="text-highlight">{state==='waiting'?'Waiting for data':state==='failed'?'Prediction failed':
        state==='paused'?'Paused':!latest?'Running inference…':<Countdown deadline={new Date(deadline).toISOString()}/>}</strong>
      <div className="flex flex-wrap gap-2">
        {!single && (playing||state==='paused') && <button className="button-primary" onClick={toggle}>{playing?'Pause':'Resume'}</button>}
        {state==='failed' && <button className="button-primary" onClick={()=>{setError('');setDeadline(0);setState('running')}}>Retry</button>}
        <button className={secondary} disabled={reading} onClick={back}>{playing?'Cancel':'Back to validation'}</button>
      </div>
    </section>
    {latest && <>
      <section className="rounded-panel p-5 bg-selected border border-highlight/30">
        <div role="status" aria-atomic="true">
          <strong className="text-highlight">Latest forecast　/　{stamp(latest.target)} UTC</strong>
          <p className="text-display my-2">{mb(latest.bytes)} MB</p>
          <p>{latest.model} · Actual pending</p>
        </div>
        <button className={secondary+' mt-4'} onClick={()=>{if(playing)toggle();setDetails(true)}}>View prediction result</button>
      </section>
      <section className={panel+' p-4'}>
        <h2 className="text-subtitle mb-3">Hourly results · MB</h2>
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-right text-caption max-sm:text-label tabular-nums">
            <thead><tr>{['UTC','Forecast','Actual','Abs. error'].map(t=><th key={t}>{t}</th>)}</tr></thead>
            <tbody>{rows.slice().reverse().map(r=>{
              const observed=actual.get(r.target)
              return <tr className="border-t border-divider" key={r.target}>
                <td className="py-3">{stamp(r.target)}</td><td className="text-highlight">{mb(r.bytes)}</td>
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
    {error && <p className="text-danger" role="alert">{error}</p>}
  </div>
}
