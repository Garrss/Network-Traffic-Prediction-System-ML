import { useEffect, useRef, useState } from 'react'
import { convert, date, time } from '@/features/forecast/application/replay'
import { columns, features, HOUR, readCSV, toCSV, validate, type Input, type Model } from '../application/input'
import { predict } from '../application/predict'
import { historical, institutions, observed } from '../infrastructure/historical'

const initial = '2024-07-10T12:00'
const examples = ['Complete history', 'Gap in history', 'Missing last value']
const panel = 'panel min-w-0 border border-main/10 max-md:p-4'
const secondary = 'min-h-touch cursor-pointer rounded-control border border-highlight/30 bg-selected px-3 text-control text-highlight hover:border-highlight'
const modes: Model[] = ['Auto','Fusion 50/50','XGBoost','LSTM ensemble']
const utc = (ms:number) => new Date(ms).toISOString().slice(11,16)
const template = toCSV(historical('128',Date.parse(initial+'Z')))
const format = (v:number) => v.toLocaleString('en-US')

function TemplateColumns() {
  return (
      <table className="my-3 w-full text-left text-caption">
        <thead><tr className="text-highlight"><th>Column</th><th className="text-right">Example</th></tr></thead>
        <tbody>{template.split('\n').at(-1)!.split(',').map((v,i)=><tr key={i} className="border-t border-main/10"><td className="py-2 break-all">{columns[i]}</td><td className="text-right tabular-nums wrap-anywhere">{v}</td></tr>)}</tbody>
      </table>
  )
}

function Template() {
  const dialog = useRef<HTMLDialogElement>(null)
  return <section className={panel}>
    <h2 className="text-subtitle">CSV template</h2>
    <p className="my-2 text-support">9 columns · Hourly UTC · July CEST = UTC+2</p>
    <TemplateColumns />
    <p className="text-caption text-support">Use unique hourly timestamps and raw bytes. Include the previous hour and the same hour last week. Leave the forecast hour out. The target follows the last timestamp.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button className={secondary+" max-md:w-full"} onClick={()=>dialog.current?.showModal()}>Preview Template</button>
      <a className="py-2 text-control text-highlight hover:underline" download="128_complete.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(template)}>Download Template</a>
    </div>
    <dialog ref={dialog} className="panel m-auto w-[min(95%,31rem)] text-main backdrop:bg-black/70" aria-labelledby="template-title">
      <h2 id="template-title" className="text-subtitle">CSV template</h2>
      <TemplateColumns />
      <form method="dialog"><button className="button-primary">Close</button></form>
    </dialog>
  </section>
}

function Preview({input}:{input: Input}) {
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h2 className="text-subtitle">Data preview</h2>
      <span className="text-caption text-support">{new Date(input.rows.at(-1)![0]!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} · UTC</span>
    </div>
    <table className="my-3 w-full table-fixed text-right text-caption wrap-anywhere tabular-nums">
      <thead className="text-support"><tr><th className="w-1/5 text-left">Time</th><th>n_bytes</th><th>n_flows</th></tr></thead>
      <tbody>{input.rows.slice(-4).map(([ms,bytes,flows])=><tr className="border-b border-main/10" key={ms}>
        <td className="py-2 text-left">{utc(ms!)}</td><td>{format(bytes!)}</td><td>{format(flows!)}</td>
      </tr>)}</tbody>
    </table>
    <p className="text-control text-highlight">Target · {new Date(input.target).toISOString().slice(0,10)} · {utc(input.target)}–{utc(input.target+HOUR)} UTC</p>
    <p className="mt-1 text-caption text-support">{date(input.target)} · {time(input.target)}–{time(input.target+HOUR)} Europe/Prague · Excluded from input</p>
  </section>
}

function Result({result,actual}:{result:ReturnType<typeof predict>;actual?:number}) {
  const [reveal,setReveal] = useState(false)
  const [unit,setUnit] = useState<'Mbps'|'GB'>('Mbps')
  const value = (bytes:number)=>convert(bytes,unit).toFixed(6).replace(/(\.\d{3})0+$/, '$1')+' '+unit
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({preventScroll:true})
    heading.current?.closest('section')?.scrollIntoView({block:'nearest'})
  }, [])
  return <section className="rounded-panel border border-highlight/30 bg-selected p-inset" aria-live="polite">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 ref={heading} tabIndex={-1} className="text-subtitle outline-none">Prediction result</h2>
      <select aria-label="Result unit" className="form-control" value={unit} onChange={e=>setUnit(e.target.value as typeof unit)}><option>Mbps</option><option>GB</option></select>
    </div>
    <p className="my-2 text-metric text-highlight">{value(result.bytes)}</p>
    <p className="text-control">{result.model} · Next hour</p>
    <div className="mt-3 divide-y divide-main/10 text-support">
      {([['LSTM ensemble',result.lstm],['XGBoost',result.xgb]] as const).map(([label,n])=>
        <p key={label} className="flex flex-wrap justify-between gap-1 py-2">{label}<strong className="text-main">{n===null?'Unavailable':value(n)}</strong></p>)}
    </div>
    {actual !== undefined && (reveal ? <div className="mt-2 border-t border-highlight/30 pt-3">
      <p>Observed traffic · {value(actual)}</p><p>Absolute error · {value(Math.abs(actual-result.bytes))}</p>
    </div> : <button className={secondary+' mt-3 w-full'} onClick={()=>setReveal(true)}>Reveal observed traffic</button>)}
  </section>
}

export default function PlaygroundPage({ query }: { query?: string }) {
  const params = new URLSearchParams(query)
  const institution = params.get('institution') ?? ''
  const hour = Number(params.get('target'))
  const fromChart = institutions.includes(institution) && hour >= Date.parse('2024-06-02T22:00Z')
    && hour < Date.parse('2024-07-14T22:00Z') && hour % HOUR === 0
  const [csv,setCsv] = useState(false)
  const [id,setId] = useState(fromChart ? institution : '128')
  const [stamp,setStamp] = useState(fromChart ? new Date(hour).toISOString().slice(0,16) : initial)
  const [file,setFile] = useState<{name:string;input:Input}>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const request = useRef(0)
  const target = Date.parse(stamp+'Z')
  const input = csv ? file?.input : stamp && Number.isFinite(target) ? historical(id,target) : undefined

  async function upload(f:File) {
    const token = ++request.current
    setBusy(true)
    setFile(undefined)
    setError('')
    try {
      const input = await readCSV(f)
      if (request.current===token) setFile({name:f.name,input})
    } catch(err) {
      if (request.current===token) setError((err as Error).message)
    } finally {
      if (request.current===token) setBusy(false)
    }
  }

  function sample(i:number) {
    const text = i === 1
      ? toCSV(historical('8', Date.parse('2024-06-03T12:00Z')))
      : template
    const lines = text.split('\n')
    if (i === 2) {
      const last = lines.pop()!.split(',')
      last[columns.indexOf('n_bytes')] = ''
      lines.push(last.join(','))
    }
    const name = ['128_complete.csv','8_gap.csv','128_missing.csv'][i]!
    void upload(new File([lines.join('\n')], name, {type:'text/csv'}))
  }

  return <>
    <div className="grid w-full max-w-sm grid-cols-2 rounded-control bg-panel" role="group" aria-label="Input source">
      {['Historical Data','Upload CSV'].map((label,i)=>
        <button key={label} aria-pressed={csv===Boolean(i)} onClick={()=>setCsv(Boolean(i))}
          className="min-h-touch cursor-pointer rounded-control border-b-2 border-transparent text-control hover:bg-input aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">{label}</button>)}
    </div>
    <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--panel-gap)] max-md:gap-4 @min-[43rem]:grid-cols-[1fr_1.12fr]">
      <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)] max-md:gap-4">
        {csv ? <>
          <section className={file ? panel : "rounded-panel border border-highlight/30 bg-selected/50 p-inset text-center max-md:py-6"} onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            const files=e.dataTransfer.files
            if(files.length===1) void upload(files[0]!)
            else {request.current++;setBusy(false);setFile(undefined);setError('Choose one CSV file.')}
          }}>
            {!file && <svg aria-hidden="true" className="mx-auto mb-3 mt-2 size-9 text-prediction" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V2m-6 6 6-6 6 6M2 15v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5" />
            </svg>}
            <h2 className="text-subtitle wrap-anywhere">{file?.name ?? 'Choose an hourly CSV'}</h2>
            <p className="my-2 text-support">{file ? 'Institution '+file.input.id+' · '+file.input.rows.length+' rows · 9 columns' : 'One CESNET institution per file · Up to 5 MB'}</p>
            <div className={file ? "flex flex-wrap gap-2" : "flex justify-center max-md:mt-4"}>
              <label className={`relative overflow-hidden focus-within:ring-2 focus-within:ring-focus ${file ? secondary+" inline-flex items-center" : "button-primary min-w-44 hover:bg-action-hover"}`}>
                {busy?'Reading CSV…':file?'Replace File':'Choose CSV'}
                <input type="file" accept=".csv,text/csv" disabled={busy}
                  className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={event=>{
                    const selected = event.target.files?.[0]
                    if (selected) void upload(selected)
                    event.target.value=''
                  }} />
              </label>
              {file && <button className={secondary} onClick={()=>setFile(undefined)}>Remove file</button>}
            </div>
            {error && <p className="mt-3 text-highlight" role="alert">{error}</p>}
          </section>
          {!file && <section className={panel}>
            <h2 className="mb-3 text-subtitle">Try a sample file</h2>
            <div className="grid gap-2">{examples.map((label,i)=><button key={label} className={secondary} disabled={busy} onClick={()=>sample(i)}>{label}</button>)}</div>
          </section>}
        </> : <section className={panel}>
          <h2 className="mb-3 text-subtitle">Historical selection</h2>
          <label className="grid gap-1 text-support">Institution
            <select className="form-control" value={id} onChange={e=>setId(e.target.value)}>
              {institutions.map(k=><option key={k} value={k}>Institution {k}</option>)}
            </select>
          </label>
          <div className="my-3 flex flex-wrap gap-3 text-support">
            <label className="grid min-w-[9rem] flex-1 gap-1">Target date
              <input type="date" className="form-control w-full min-w-0" min="2024-06-02" max="2024-07-15" value={stamp.split('T')[0]} onChange={e=>setStamp(e.target.value+'T'+stamp.split('T')[1])} />
            </label>
            <label className="grid gap-1">Hour · UTC
              <select className="form-control" value={stamp.split('T')[1]} onChange={e=>setStamp(stamp.split('T')[0]+'T'+e.target.value)}>
                {Array.from({length:24},(_,i)=><option key={i}>{String(i).padStart(2,'0')}:00</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={secondary} onClick={()=>{setId('128');setStamp(initial)}}>Complete history</button>
            <button className={secondary} onClick={()=>{setId('8');setStamp('2024-06-03T12:00')}}>Gap in history</button>
          </div>
        </section>}
        {input && input.rows.length>0 && <Preview input={input} />}
      </div>
      {input ? <Inference key={csv?'csv'+request.current:id+stamp} input={input} csv={csv} /> :
        csv ? <Template /> : <p className={panel} role="status">Choose a valid date and hour.</p>}
    </div>
    <p className="text-caption text-support">{csv?'Files stay in your browser. Calendar flags use the CESNET dataset period.':'Observed traffic stays hidden until you reveal it.'}</p>
  </>
}

function Inference({input,csv}:{input:Input;csv:boolean}) {
  const check = validate(input)
  const [choice,setChoice] = useState<Model>('Auto')
  const [running,setRunning] = useState(false)
  const [result,setResult] = useState<ReturnType<typeof predict>>()
  const [failure,setFailure] = useState('')
  const full = check.count===24
  const model = choice==='Auto' ? full?'Fusion 50/50':'XGBoost Fallback' : choice
  const unavailable = !csv && observed(input)===undefined ? 'No historical target available. Choose a different hour.' : check.error
  useEffect(()=>{
    if(!running || unavailable) return
    const task = window.setTimeout(()=>{
      try {setResult(predict(features(input),check.sequence,choice))}
      catch(err){setFailure((err as Error).message)}
      finally {setRunning(false)}
    },50)
    return ()=>window.clearTimeout(task)
  },[running,choice,input])
  const vector = unavailable ? undefined : features(input)
  const missing = vector?.filter(Number.isNaN).length ?? 0
  const checks = [
    ['Required columns','9 / 9 matched'],
    ['Institution profile',check.profile===undefined?'Unknown':input.id+' found'],
    ['Hourly timestamps',input.rows.length+' unique'],
    ['Weekly lag',Number.isFinite(check.weekly)?'Available':'Missing'],
    ['Previous hour',check.previous?'Available':'Missing'],
    ['LSTM window',check.count+' / 24 hours'],
  ]
  return <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)]">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subtitle">Feature validation</h2>
        <strong className="text-highlight">{unavailable?'Missing data':full?'Passed':'Fallback'}</strong>
      </div>
      <dl className="my-2 divide-y divide-main/10">
        {checks.map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-1 py-2">
          <dt className="text-support">{label}</dt><dd className="font-bold wrap-anywhere">{value}</dd>
        </div>)}
      </dl>
      <p role="status" className="text-caption text-highlight">{unavailable || (missing ? 'XGBoost · '+missing+' of 25 features missing. The model uses its trained defaults.' : 'XGBoost · 25 features available')}</p>
    </section>
    {!unavailable && <section className="rounded-panel border border-highlight/30 bg-selected/60 p-inset">
      <label className="flex flex-wrap items-center justify-between gap-2 text-control text-highlight">
        {running ? 'Running inference…' : result ? 'Model used' : failure ? 'Inference failed' : 'Ready for inference'}
        <select aria-label="Model" className="form-control" value={choice} disabled={running} onChange={e=>{setChoice(e.target.value as Model);setResult(undefined);setFailure('')}}>
          {modes.map(m=><option key={m} disabled={!full&&(m==='Fusion 50/50'||m==='LSTM ensemble')}>{m}</option>)}
        </select>
      </label>
      <h2 className="mt-3 text-subtitle text-highlight">{model}</h2>
      <p className="my-2 text-support">{!full?'The LSTM needs 24 consecutive hours. XGBoost handles gaps in the window.':model==='Fusion 50/50'?'LSTM and XGBoost each contribute 50%. All 24 hourly values are available.':'All 24 hourly values are available.'}</p>
      {failure && <p role="alert">{failure}</p>}
      {!result && <button className="button-primary w-full" disabled={running} onClick={()=>{setFailure('');setRunning(true)}}>{running?'Running inference…':failure?'Retry Inference':'Run Inference'}</button>}
    </section>}
    {result && <Result result={result} actual={csv?undefined:observed(input)} />}
  </div>
}
