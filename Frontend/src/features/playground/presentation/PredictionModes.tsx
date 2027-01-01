import { useSession } from '../../automation/presentation/SessionProvider'
import { useEffect, useRef, useState } from 'react'
import { Brand } from '@/app/DashboardLayout'
import { Dialog } from '@/app/Dialog'
import { clock, panel, secondary, stamp } from '../../forecast/presentation/ReplayResults'
import { HOUR, readCSV, toCSV, validate, type Input, type Model } from '../application/input'
import { appendObservations, firstTarget, windowFor } from '../application/csvReplay'
import { historical } from '../infrastructure/historical'
import { CsvPlayer } from './CsvPlayer'

type Mode='Automatic Replay'|'Single Prediction'|'Background Prediction'
type Screen='modes'|'upload'|'ready'|'run'|'review'|'away'|'return'
type Source={name:string;input:Input}
const cards: [Mode,string,string,string][]=[
  ['Automatic Replay','01　/　AUTOMATIC','Keep this tab open. Get a forecast every 5 seconds until the file runs out.','Upload 173 rows & replay'],
  ['Single Prediction','02　/　ONE RESULT','Forecast one hour from 168 hours of traffic. No schedule is created.','Use 168 rows'],
  ['Background Prediction','03　/　DESIGN PREVIEW','Preview an hourly schedule while you are away. No upload or server job.','Preview schedule'],
]
const target=Date.parse('2024-07-10T12:00Z')
const base=historical('128',target)
const template=toCSV(base)
const demo=toCSV({...historical('128',target),rows:[...historical('128',target).rows,
  ...historical('128',target+5*HOUR).rows.slice(-5)]})
const box=panel+' p-5 md:p-6 grid content-start gap-5 lg:min-h-[32rem]'
const grid='grid grid-cols-1 lg:grid-cols-[1.28fr_1fr] gap-5'
function facts(items: [string,string|number][]){
  return <dl className="grid gap-5">{items.map(([key,v])=><div className="flex flex-wrap justify-between gap-1" key={key}>
    <dt className="text-support">{key}</dt><dd className="font-bold">{v}</dd></div>)}</dl>
}

export function PredictionModes({existing,close,history}:{existing?:Source;close:()=>void;history:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const picker=useRef<HTMLInputElement>(null)
  const token=useRef(0)
  const [mode,setMode]=useState<Mode>('Automatic Replay')
  const {session}=useSession()
  const replay=session?.source.csv
  const resume=!!replay && new URLSearchParams(window.location.hash.split('?')[1]).has('replay')
  const [screen,setScreen]=useState<Screen>(resume?'run':'modes')
  const [source,setSource]=useState(resume?{name:'Active CSV',input:replay!.input}:existing)
  const [model,setModel]=useState<Model>(resume?replay!.choice:'Auto')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [preview,setPreview]=useState(false)
  const [single,setSingle]=useState(false)
  const [duration,setDuration]=useState(24)
  const title=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{dialog.current?.showModal();return ()=>{token.current++}},[])
  useEffect(()=>{dialog.current?.scrollTo(0,0);title.current?.focus()},[screen])
  function navigate(next:Screen){
    token.current++
    setBusy(false);setError('');setPreview(false);setScreen(next)
  }
  async function load(files:File[]){
    const id=++token.current
    setBusy(true);setError('')
    try {
      if(files.length!==1) throw Error('Choose one hourly CSV.')
      const file=files[0]!
      const parsed=await readCSV(file)
      const input=screen==='return'?appendObservations(data??base,parsed):parsed
      if(id!==token.current)return
      if(screen==='return') setMode('Automatic Replay')
      setSource({name:file.name,input});setModel('Auto');navigate('ready')
    }catch(e){if(id===token.current)setError((e as Error).message)}
    finally{if(id===token.current)setBusy(false)}
  }
  const data=source?.input
  const automatic=mode==='Automatic Replay'
  const background=mode==='Background Prediction'
  const first=data?firstTarget(data):0
  const current=data && windowFor(data,automatic && first<=data.target?first:data.target)
  const check=current && validate(current)
  const extra=data?(data.target-first)/HOUR:0
  const gap=data?.rows.find((row,i)=>i && row[0]!>=first && row[0]!==data.rows[i-1]![0]!+HOUR)
  const issue=check?.error || (automatic && extra<0?'Include the observation 168 hours before the target.':
    automatic && gap?'Missing hourly data before '+stamp(gap[0]!)+' UTC. Replace the CSV.':'')
  const full=check?.count===24
  const example=automatic?demo:template
  const singleReady=data && validate(windowFor(data,data.target))
  function run(one:boolean){
    setSingle(one)
    navigate('run')
  }
  return <Dialog ref={dialog} onClose={close} aria-label="Prediction modes"
    className="m-0 w-full max-w-none h-dvh max-h-none! bg-page text-main">
    <div className={'mx-auto px-4 md:px-8 pb-10 text-sm '+(screen==='modes'?'max-w-[73rem] lg:px-[3.75rem]':'max-w-[80rem] lg:px-[3.75rem]')}>
      <header className="flex min-h-19 gap-2 flex-wrap items-center border-b border-divider">
        <div className="max-[375px]:[&>div>div]:hidden"><Brand/></div>{screen==='modes'?<details className="relative ml-auto">
          <summary className={secondary}>CSV examples</summary>
          <div className={panel+' absolute right-0 mt-2 p-3 grid gap-2 w-52 shadow-xl z-10'}>
            <a className={secondary} download="128_replay.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(demo)}>Replay · 173 rows</a>
            <a className={secondary} download="128_complete.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(template)}>Single · 168 rows</a>
          </div>
        </details>:<span className="hidden md:block ml-8 text-support">Traffic Lab　 /　 Playground</span>}
        {screen!=='modes' && <button className={secondary+' ml-auto'} onClick={()=>navigate('modes')}>Demo index</button>}
        <button className={secondary+' min-w-11'} aria-label="Close prediction modes" onClick={close}>×</button>
      </header>
      {screen==='modes'?<>
        <p className="mt-5 text-label text-highlight">PREDICTION PLAYGROUND　/　UPLOAD CSV</p>
        <h2 ref={title} tabIndex={-1} className="mt-2 text-heading md:text-display">Choose prediction mode</h2>
        <p className="text-support text-base mt-4">Upload once. Each forecast uses the previous 168 hours to predict the next hour.</p>
        <div className="grid gap-4 md:grid-cols-3 mt-10">
          {cards.map(([name,label,desc,action])=><section key={name} className={panel+' min-w-0 wrap-anywhere flex flex-col gap-3 p-4 md:min-h-[19rem] first:bg-selected first:border-highlight/50'}>
            <strong className="text-caption text-highlight">{label}</strong>
            <h3 className="text-subtitle lg:text-metric">{name==='Automatic Replay'?'Local CSV Replay':name}</h3>
            <p className="text-support text-base mb-5">{desc}</p>
            <button className={(name==='Automatic Replay'?'button-primary':secondary)+' mt-auto'} onClick={()=>{
              setMode(name);setModel('Auto')
              navigate(name==='Background Prediction'?'review':source?'ready':'upload')
            }}>{name!=='Background Prediction' && source?'Use '+source.name:action}</button>
          </section>)}
        </div>
        <p className="mt-10 mb-3">Need a schedule with CESNET data?</p>
        {replay && <button className={secondary+' w-full mb-2'} onClick={()=>{setSource({name:'Active CSV',input:replay.input});setMode('Automatic Replay');setModel(replay.choice);run(false)}}>Return to CSV replay</button>}
        <a href={session?"#traffic-forecast":"#traffic-forecast?setup"} className={secondary+' w-full'}>{session?"View active replay":"Open historical scheduling"}</a>
      </>:<>
        <div className="my-5 flex flex-wrap items-center justify-between gap-2">
          <h2 ref={title} tabIndex={-1} className="text-display max-sm:text-2xl">Prediction Playground</h2>
          <strong className="text-highlight">{background?'Background Prediction · Design Preview':'Local CSV'}</strong>
        </div>
        {!background && <div className="grid grid-cols-2 gap-2 max-w-92 mb-8">
          <button className={secondary} onClick={history}>Historical Data</button>
          <button className="button-primary" onClick={()=>navigate('upload')}>Upload CSV</button>
        </div>}
        {screen==='upload' && <div className={grid}>
          <section className={box}>
            <h3 className="text-subtitle">Upload traffic data</h3>
            <div className="text-center bg-selected/50 border border-highlight/40 rounded-card py-9 px-3" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void load([...e.dataTransfer.files])}}>
              <strong className="text-metric text-highlight">CSV</strong>
              <p className="my-5">Drop an hourly CSV here</p>
              <input ref={picker} hidden type="file" accept=".csv" aria-label="Hourly CSV" onChange={e=>{
                const files=[...e.target.files??[]];e.target.value='';if(files.length)void load(files)
              }}/>
              <button className="button-primary min-w-44" onClick={()=>picker.current?.click()}>Choose file</button>
            </div>
            <p className="text-support">Your traffic stays in this browser. Keep this tab open during a local replay.</p>
            {busy && <p role="status">Validating CSV…</p>}
            {error && <p role="alert" className="text-danger">{error}</p>}
            <button className={secondary+' mt-5'} onClick={()=>void load([new File([example],automatic?'128_replay.csv':'128_complete.csv')])}>
              Try the {automatic?173:168}-row demo</button>
          </section>
          <section className={box}>
            <h3 className="text-subtitle">File requirements</h3>
            {facts([['File size','Up to 5 MB'],['Institution','One trained ID'],['Columns','9 required'],['Time','Hourly UTC']])}
            <p className="text-support">Use unique timestamps, nonnegative integer counts and ratios from 0 to 1.</p>
            <a className={secondary} download="128_complete.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(template)}>Download CSV template</a>
            <button className={secondary} onClick={()=>setPreview(!preview)}>View CSV template</button>
            {preview && <p className="wrap-anywhere">{template.split('\n')[0]}</p>}
          </section>
        </div>}
        {screen==='ready' && source && data && current && check && <div className={grid}>
          <section className={box}>
            <div><h3 className="text-subtitle wrap-anywhere">{source.name}</h3><p className="mt-2 text-support">Institution {data.id}　/　{data.rows.length} rows　/　9 columns</p></div>
            <p role="status" className="rounded-control border border-highlight/30 bg-selected p-3 text-highlight">{issue || 'Ready · '+(model==='Auto'?full?'Fusion 50/50':'XGBoost Fallback':model)}</p>
            {facts([[automatic?'First target':'Target',stamp(current.target)+' UTC'],['Previous hour',clock(current.target-HOUR)+' UTC'],['Weekly lag',Number.isFinite(check.weekly)?'Available':'Missing'],['Recent history',check.count+' / 24 hours']])}
            <p className="text-support">25 XGBoost features · {full?'Complete':'Incomplete'} LSTM input</p>
            <div className="grid grid-cols-2 gap-2"><button className={secondary} onClick={()=>navigate('upload')}>Replace file</button>
              <button className={secondary} onClick={()=>setPreview(!preview)}>Preview rows</button></div>
            {preview && <div className="max-h-60 min-w-0 overflow-auto"><pre className="text-caption">{toCSV(current)}</pre></div>}
          </section>
          <section className={box}>
            <h3 className="text-subtitle">{mode}</h3>
            {automatic && facts([['First window','168 hours'],['Extra observations',Math.max(0,extra)+' hours'],['Forecast targets',issue?0:extra+1],['Demo interval','5 seconds']])}
            <label className="grid gap-2">Model selection
              <select className="form-control" value={model} onChange={e=>setModel(e.target.value as Model)}>
                {['Auto','Fusion 50/50','XGBoost','LSTM ensemble'].map(m=><option disabled={!full && (m==='Fusion 50/50'||m==='LSTM ensemble')} key={m}>{m}</option>)}
              </select>
            </label>
            <p className="text-support">{automatic?'Each step reveals one observation. The final target has no actual yet.':'Predict one hour after the final observation.'}</p>
            {automatic && session ? <a className={secondary} href="#traffic-forecast">View active replay before starting another</a> : <button className="button-primary" disabled={!!issue} onClick={()=>run(!automatic)}>{automatic?'Replay now':'Run prediction'}</button>}
            {automatic && <button className={secondary} disabled={!!singleReady?.error || (singleReady?.count!==24 && ['Fusion 50/50','LSTM ensemble'].includes(model))} onClick={()=>run(true)}>Predict only {clock(data.target)} UTC</button>}
          </section>
        </div>}
        {screen==='run' && data && <CsvPlayer input={data} choice={model} single={single} back={()=>navigate('ready')} save={(input,name)=>setSource({input,name})}/>}
        {background && <section className={panel+' max-w-3xl mx-auto grid gap-5 p-6'}>
          <h3 className="text-metric">{screen==='review'?'Schedule review':screen==='away'?'Away':'Return'}</h3>
          <p className="text-highlight">Design Preview · Illustrative only. No file is uploaded and no schedule is saved.</p>
          {facts([['Source',source?.name??'128_complete.csv · Example'],['Institution',data?.id??'128'],['First target',stamp(data?.target??target)+' UTC'],['Interval','1 hour'],['Model','Auto']])}
          {screen==='review'?<>
            <label className="grid gap-2">Duration<select className="form-control" value={duration} onChange={e=>setDuration(Number(e.target.value))}>
              {[24,48,72].map(n=><option value={n} key={n}>{n} hours</option>)}</select></label>
            <button className="button-primary" onClick={()=>navigate('away')}>Preview time away</button>
          </>:screen==='away'?<>
            <p>Imagine leaving for three hours. A future scheduling service would need fresh hourly observations to continue.</p>
            <button className="button-primary" onClick={()=>navigate('return')}>Return to preview</button>
          </>:<>
            <p>Three hours later · 1 of {duration} targets could run from the original history. Two more would be waiting for observations.</p>
            <p>Next observation needed · {stamp(data?.target??target)} UTC</p>
            <label className="grid gap-2">Updated CSV · Validate locally
              <input type="file" className="form-control max-w-full" disabled={busy} accept=".csv" onChange={e=>{
                const f=e.target.files?.[0];e.target.value='';if(f)void load([f])
              }}/>
            </label>
            {error && <p role="alert" className="text-danger">{error}</p>}
            <p className="text-support">A valid update opens local replay validation. This preview creates no server jobs.</p>
            <button className={secondary} onClick={()=>navigate('review')}>Review schedule</button>
          </>}
        </section>}
      </>}
    </div>
  </Dialog>
}
