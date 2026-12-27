import { useEffect, useRef, useState } from 'react'
import { convert, date, time } from '@/features/forecast/application/replay'
import { columns, features, HOUR, parseCSV, toCSV, validate, type Input, type Model } from '../application/input'
import { predict } from '../application/predict'
import { historical, institutions, observed } from '../infrastructure/historical'

const initial = '2024-07-10T12:00'
const examples = ['Complete history', 'Gap in history', 'Missing last value']
const panel = 'panel min-w-0 border border-main/10'
const secondary = 'min-h-touch cursor-pointer rounded-control border border-highlight/30 bg-selected px-3 text-control text-highlight hover:border-highlight'
const modes: Model[] = ['Auto','Fusion 50/50','XGBoost','LSTM ensemble']
const utc = (ms:number) => new Date(ms).toISOString().slice(11,16)
const template = toCSV(historical('128',Date.parse(initial+'Z')))
const format = (v:number) => v.toLocaleString('en-US')

function Template() {
  const dialog = useRef<HTMLDialogElement>(null)
  return <section className={panel}>
    <h2 className="text-subtitle">CSV template</h2>
    <p className="my-2 text-support">9 columns · Hourly UTC · Raw bytes</p>
    <p className="text-caption text-support">Include the previous hour and the same hour last week. Leave the forecast hour out. The target follows the last timestamp.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button className={secondary} onClick={()=>dialog.current?.showModal()}>Preview Template</button>
      <a className="py-2 text-control text-highlight hover:underline" download="128_complete.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent(template)}>Download Template</a>
    </div>
    <dialog ref={dialog} className="panel m-auto w-[min(95%,31rem)] text-main backdrop:bg-black/70" aria-labelledby="template-title">
      <h2 id="template-title" className="text-subtitle">CSV template</h2>
      <table className="my-3 w-full text-left text-caption">
        <thead><tr className="text-highlight"><th>Column</th><th>Example</th></tr></thead>
        <tbody>{template.split('\n').at(-1)!.split(',').map((v,i)=><tr key={i} className="border-t border-main/10"><td className="py-2 break-all">{columns[i]}</td><td className="break-all">{v}</td></tr>)}</tbody>
      </table>
      <form method="dialog"><button className="button-primary">Close</button></form>
    </dialog>
  </section>
}

function Preview({input}:{input: Input}) {
  return <section className={panel}>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h2 className="text-subtitle">Data preview</h2>
      <span className="text-caption text-support">{input.rows.length} rows · UTC</span>
    </div>
    <table className="my-3 w-full text-right text-caption tabular-nums">
      <thead className="text-support"><tr><th className="text-left">Time</th><th>n_bytes</th><th>n_flows</th></tr></thead>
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
  return <section className="rounded-panel border border-highlight/30 bg-selected p-inset" aria-live="polite">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-subtitle">Prediction result</h2>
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

export default function PlaygroundPage() {
  const [csv,setCsv] = useState(false)
  const [id,setId] = useState('128')
  const [stamp,setStamp] = useState(initial)
  const [file,setFile] = useState<{name:string;input:Input}>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  const target = Date.parse(stamp+'Z')
  const input = csv ? file?.input : stamp && Number.isFinite(target) ? historical(id,target) : undefined

  function load(name:string,text:string) {
    setFile(undefined)
    setError('')
    try {
      const input = parseCSV(text)
      setFile({name,input})
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function upload(f:File) {
    const token = ++request.current
    setBusy(true)
    setFile(undefined)
    setError('')
    try {
      if (!/\.csv$/i.test(f.name) || f.size>5*1024*1024) throw Error('Select a CSV file up to 5 MB.')
      const text = await f.text()
      if (request.current===token) load(f.name,text)
    } catch(err) {
      if (request.current===token) setError((err as Error).message)
    } finally {
      if (request.current===token) setBusy(false)
    }
  }

  function sample(i:number) {
    request.current++
    const gap = i===1
    const example = gap ? historical('8',Date.parse('2024-06-03T12:00Z')) : historical('128',Date.parse(initial+'Z'))
    if (i===2) example.rows[example.rows.length-1] = example.rows.at(-1)!.map((n,j)=>j===1?NaN:n)
    load(['128_complete.csv','8_gap.csv','128_missing.csv'][i]!,toCSV(example).replace(',NaN,',',,'))
  }

  return <>
    <div className="grid w-full max-w-sm grid-cols-2 rounded-control bg-panel" role="group" aria-label="Input source">
      {['Historical Data','Upload CSV'].map((label,i)=>
        <button key={label} aria-pressed={csv===Boolean(i)} onClick={()=>setCsv(Boolean(i))}
          className="min-h-touch cursor-pointer rounded-control border-b-2 border-transparent text-control hover:bg-input aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">{label}</button>)}
    </div>
    <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--panel-gap)] @min-[43rem]:grid-cols-[1fr_1.12fr]">
      <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)]">
        {csv ? <>
          <section className="rounded-panel border border-highlight/30 bg-selected/50 p-inset text-center" onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            const files=e.dataTransfer.files
            if(files.length===1) void upload(files[0]!)
            else {request.current++;setBusy(false);setFile(undefined);setError('Choose one CSV file.')}
          }}>
            <input hidden ref={picker} type="file" accept=".csv,text/csv" onChange={e=>{
              const f=e.target.files?.[0]
              if(f) void upload(f)
              e.target.value=''
            }} />
            <h2 className="text-subtitle wrap-anywhere">{file?.name ?? 'Choose an hourly CSV'}</h2>
            <p className="my-2 text-support">{file ? 'Institution '+file.input.id+' · '+file.input.rows.length+' rows · 9 columns' : 'One CESNET institution per file · Up to 5 MB'}</p>
            <button className="button-primary min-w-36" disabled={busy} onClick={()=>picker.current?.click()}>{busy?'Reading CSV…':file?'Replace File':'Choose CSV'}</button>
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
            <label className="grid min-w-0 flex-1 gap-1">Target date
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
    if(!running) return
    const task = window.setTimeout(()=>{
      try {setResult(predict(features(input),check.sequence,choice))}
      catch(err){setFailure((err as Error).message)}
      finally {setRunning(false)}
    },50)
    return ()=>window.clearTimeout(task)
  },[running,choice,input])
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
      <p role="status" className="text-caption text-highlight">{unavailable || 'XGBoost · 25 features available'}</p>
    </section>
    {!unavailable && <section className={panel}>
      <label className="flex flex-wrap items-center justify-between gap-2 text-control">Model
        <select className="form-control" value={choice} disabled={running} onChange={e=>{setChoice(e.target.value as Model);setResult(undefined);setFailure('')}}>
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
