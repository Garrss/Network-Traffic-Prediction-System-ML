import { Dialog } from '@/app/Dialog'
import { PredictionResult, type Unit } from './PredictionResult'
import { sensitivity } from '../application/explanation'
import { inferHistorical } from '../infrastructure/inference'
import { ScenarioMenu, SelectionSummary, type Scenario } from './Scenarios'
import { transition, type Run, type Prediction } from '../application/run'
import { getJson, useRemote } from '@/app/Remote'
import { useMemo, useEffect, useReducer, useRef, useState } from 'react'
import { date, time } from '@/features/forecast/application/replay'
import { columns, features, HOUR, readCSV, toCSV, validate, type Input, type Model } from '../application/input'
import { historical, institutions, observed, splitWindow } from '../infrastructure/historical'

const initial = '2024-07-10T12:00'
const examples = ['Complete history', 'Gap in history', 'Missing last value', 'Missing weekly lag']
const panel = 'panel min-w-0 border border-main/10 max-md:p-4'
const secondary = 'button-secondary'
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
    <Dialog ref={dialog} className="panel m-auto w-[min(95%,31rem)]" aria-labelledby="template-title">
      <h2 id="template-title" className="text-subtitle">CSV template</h2>
      <TemplateColumns />
      <form method="dialog"><button className="button-primary">Close</button></form>
    </Dialog>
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

export default function PlaygroundPage({ query }: { query?: string }) {
  const params = new URLSearchParams(query)
  const institution = params.get('institution') ?? ''
  const hour = Number(params.get('target'))
  const fromChart = /^\d{1,9}$/.test(institution) && hour >= Date.parse('2024-06-02T22:00Z')
    && hour < Date.parse('2024-07-14T22:00Z') && hour % HOUR === 0
  const options = fromChart && !institutions.includes(institution) ? [institution, ...institutions] : institutions
  const [csv,setCsv] = useState(false)
  const [unit, setUnit] = useState<Unit>('MB')
  const [prediction, setPrediction] = useState<Prediction>()
  const [id,setId] = useState(fromChart ? institution : '128')
  const [stamp,setStamp] = useState(fromChart ? new Date(hour).toISOString().slice(0,16) : initial)
  const [file,setFile] = useState<{name:string;input:Input}>()
  const [error,setError] = useState('')
  const [scenario,setScenario] = useState<Scenario>()
  const [revision,refresh] = useReducer((n: number) => n + 1, 0)
  const summary = scenario === 'ready' || scenario === 'gap' || scenario === 'failure'
  const fileInput = useRef<HTMLInputElement>(null)
  const selection = useRef<HTMLSelectElement>(null)
  function review() {
    setScenario(undefined)
    requestAnimationFrame(() => (csv ? fileInput.current : selection.current)?.focus())
  }
  function selectScenario(next: Scenario) {
    setPrediction(undefined)
    ++request.current
    setBusy(false)
    setFile(undefined)
    setError('')
    setScenario(next)
    refresh()
    const samples = ['csv','fallback','invalid','weekly']
    const index = samples.indexOf(next)
    setCsv(index >= 0)
    if (index >= 0) sample(index)
    else {
      setId(next === 'gap' ? '8' : '128')
      setStamp(next === 'gap' ? '2024-06-03T12:00' : next === 'empty' ? '2024-07-14T22:00' : initial)
    }
  }
  const [busy,setBusy] = useState(false)
  const request = useRef(0)
  const target = Date.parse(stamp+'Z')
  const remote = !csv && !institutions.includes(id) && Number.isFinite(target)
  const load = useMemo(() => async (signal: AbortSignal) => {
    if (!remote) return null
    const params = new URLSearchParams({
      id_institution: id, format: 'playground',
      start: new Date(target - 168 * HOUR).toISOString(),
      end: new Date(target + HOUR).toISOString(),
    })
    const window = await getJson<Input>('/traffic/history?' + params, signal)
    if (window.id !== id) throw new Error('Unexpected institution')
    return splitWindow(window, target)
  }, [remote, id, target])
  const { data, status } = useRemote(load, 'historical traffic')
  const input = useMemo(() => csv ? file?.input : remote ? data?.input
    : Number.isFinite(target) ? historical(id,target) : undefined, [csv, file, remote, data, id, target])
  const actual = remote ? data?.actual : input && !csv ? observed(input) : undefined

  async function upload(f:File) {
    setPrediction(undefined)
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
    if (i === 3) lines.splice(1,1)
    if (i === 2) {
      const last = lines.pop()!.split(',')
      last[columns.indexOf('n_bytes')] = ''
      lines.push(last.join(','))
    }
    const name = ['128_complete.csv','8_gap.csv','128_missing.csv','128_weekly.csv'][i]!
    void upload(new File([lines.join('\n')], name, {type:'text/csv'}))
  }

  function newPrediction() {
    setPrediction(undefined)
    refresh()
    review()
  }

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="grid w-full max-w-[21.5rem] grid-cols-2 gap-2" role="group" aria-label="Input source">
      {['Historical Data','Upload CSV'].map((label,i)=>
        <button key={label} aria-pressed={csv===Boolean(i)} onClick={()=>{ if (csv !== Boolean(i) || summary || prediction) {
          request.current++
          setBusy(false)
          setPrediction(undefined)
          setCsv(Boolean(i))
          setScenario(undefined)
          refresh()
        } }}
          className="form-control flex cursor-pointer items-center justify-center gap-2 px-1 text-control hover:bg-panel aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">
          {i === 1 && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 13V2m-5 5 5-5 5 5M3 12v5h14v-5" /></svg>}
          {label}
        </button>)}
    </div>
    {prediction ? <label className="flex items-center gap-2 text-caption text-support">
      {csv ? 'Local CSV' : 'Historical replay'} / {unit === 'Mbps' ? 'Average rate' : 'Decimal'}
      <select className="form-control" aria-label="Result unit" value={unit} onChange={event => setUnit(event.target.value as Unit)}>
        <option>MB</option><option>GB</option><option>Mbps</option>
      </select>
    </label>
      : <ScenarioMenu onSelect={selectScenario} />}
    </div>
    {prediction && input ? <PredictionResult unit={unit} input={input} result={prediction} actual={actual} csv={csv} onNew={newPrediction} />
      : summary && input ? <div className="grid min-w-0 grid-cols-1 gap-5 @min-[43rem]:grid-cols-[1fr_1.65fr]">
      <SelectionSummary input={input} count={validate(input, 'historical').count} />
      <Inference onView={setPrediction} actual={actual} key={revision} input={input} csv={false} onReview={review} summary simulateFailure={scenario === 'failure'} />
    </div> : <div className="grid min-w-0 grid-cols-1 items-start gap-[var(--panel-gap)] max-md:gap-4 @min-[43rem]:grid-cols-[1fr_1.12fr]">
      <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)] max-md:gap-4">
        {csv ? <>
          <section className={file ? panel : "rounded-panel border border-dashed border-highlight/60 bg-selected/50 p-inset text-center max-md:py-6"} onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            const files=e.dataTransfer.files
            if(files.length===1) void upload(files[0]!)
            else {request.current++;setBusy(false);setFile(undefined);setError('Choose one CSV file.')}
          }}>
            {!file && <svg aria-hidden="true" className="mx-auto mb-3 mt-2 size-9 text-prediction" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V2m-6 6 6-6 6 6M2 15v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5" />
            </svg>}
            <h2 className="text-subtitle wrap-anywhere">{file?.name ?? 'Upload an hourly CSV'}</h2>
            <p className="my-2 text-support">{file ? 'Institution '+file.input.id+' · '+file.input.rows.length+' rows · 9 columns' : 'Drop a CSV here or choose a file · One institution · Up to 5 MB'}</p>
            <div className={file ? "flex flex-wrap gap-2" : "flex justify-center max-md:mt-4"}>
              <label className={`relative overflow-hidden focus-within:ring-2 focus-within:ring-focus ${file ? secondary : "button-primary min-w-44 hover:bg-action-hover"}`}>
                {busy?'Reading CSV…':file?'Replace File':'Choose CSV'}
                <input ref={fileInput} type="file" accept=".csv,text/csv" disabled={busy}
                  className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={event=>{
                    const selected = event.target.files?.[0]
                    if (selected) void upload(selected)
                    event.target.value=''
                  }} />
              </label>
              {file && <button className={secondary} onClick={()=>setFile(undefined)}>Remove file</button>}
            </div>
            {busy && <button className={secondary+' mt-3'} onClick={()=>{request.current++;setBusy(false)}}>Cancel upload</button>}
            {busy && <p role="status" className="mt-3 text-support">Checking columns and hourly observations…</p>}
            {error && <div role="alert" className="mt-4 rounded-card border border-highlight/30 bg-selected p-4 text-left">
              <h3 className="text-subtitle text-highlight">CSV validation error</h3>
              <p className="my-2 wrap-anywhere">{error}</p>
              <p className="text-support">Correct the file and choose it again, or try a valid sample below.</p>
              <button className={secondary+' mt-3'} onClick={()=>fileInput.current?.click()}>Replace File</button>
            </div>}
          </section>
          {!file && <section className={panel}>
            <h2 className="mb-3 text-subtitle">Try a sample file</h2>
            <div className="grid gap-2">{examples.map((label,i)=><button key={label} className={secondary} disabled={busy} onClick={()=>sample(i)}>{label}</button>)}</div>
          </section>}
        </> : <section className={panel}>
          <h2 className="mb-3 text-subtitle">Historical selection</h2>
          <p className="mb-3 text-support">Choose the first hour to forecast. Only earlier observations are used.</p>
          <label className="grid gap-1 text-support">Institution
            <select ref={selection} className="form-control" value={id} onChange={e=>setId(e.target.value)}>
              {options.map(k=><option key={k} value={k}>Institution {k}</option>)}
            </select>
          </label>
          <div className="my-3 flex flex-wrap gap-3 text-support">
            <label className="grid min-w-[9rem] flex-1 gap-1">Target date
              <input type="date" className="form-control w-full min-w-0" min="2024-06-02" max="2024-07-14" value={stamp.split('T')[0]} onChange={e=>setStamp(e.target.value+'T'+stamp.split('T')[1])} />
            </label>
            <label className="grid gap-1">Hour · UTC
              <select className="form-control" value={stamp.split('T')[1]} onChange={e=>setStamp(stamp.split('T')[0]+'T'+e.target.value)}>
                {Array.from({length:24},(_,i)=><option key={i}>{String(i).padStart(2,'0')}:00</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-main/10 pt-3">
            <button className={secondary} onClick={()=>{setId('128');setStamp(initial)}}>Complete history</button>
            <button className={secondary} onClick={()=>{setId('8');setStamp('2024-06-03T12:00')}}>Gap in history</button>
          </div>
        </section>}
        {input && input.rows.length>0 && <Preview input={input} />}
      </div>
      {remote && status ? status : input ? <Inference onView={setPrediction} actual={actual} onReview={review} key={csv?'csv'+request.current:id+stamp} input={input} csv={csv} /> :
        csv ? <Template /> : <p className={panel} role="status">Choose a valid date and hour.</p>}
    </div>}
    {!prediction && <p className="text-caption text-support">{csv?'Files stay in your browser. Calendar flags use the CESNET dataset period.':'FastAPI uses only prior hours. Observed traffic stays hidden until you reveal it.'}</p>}
  </>
}

interface InferenceProps {
  onView: (result: Prediction) => void
  actual?: number
  input: Input
  csv: boolean
  summary?: boolean
  simulateFailure?: boolean
  onReview: () => void
}

function Inference({onView,actual,input,csv,summary,simulateFailure,onReview}:InferenceProps) {
  const source = csv ? 'csv' : 'historical'
  const check = validate(input, source)
  const initialRun: Run = simulateFailure
    ? { status: 'failed', choice: 'Auto', message: 'Simulated failure. Your selection is saved. Retry to run inference.' }
    : { status: 'ready', choice: 'Auto' }
  const [run,dispatch] = useReducer(transition, initialRun)
  const { choice, status } = run
  const running = status === 'running'
  const result = status === 'complete' ? run.result : undefined
  const failure = status === 'failed' ? run.message : ''
  const full = check.count===24
  const model = choice==='Auto' ? full?'Fusion 50/50':'XGBoost Fallback' : choice
  const unavailable = !csv && actual===undefined ? 'No historical target available. Choose a different hour.' : check.error
  useEffect(()=>{
    if(!running || unavailable) return
    const controller = new AbortController()
    async function execute() {
      try {
        let result: Prediction
        if (csv) {
          const { predict } = await import('../application/predict')
          if (controller.signal.aborted) return
          result = predict(features(input), check.sequence, choice)
          result.sensitivity = sensitivity(input, result.bytes, sample =>
            predict(features(sample), validate(sample).sequence, choice).bytes)
        } else {
          result = await inferHistorical(input, choice, controller.signal)
        }
        if (!controller.signal.aborted) dispatch({type:'success',result})
      } catch(err) {
        if (!controller.signal.aborted) dispatch({type:'failure',message:err instanceof TypeError ? 'Could not reach the prediction service. Check the connection and retry.' : err instanceof Error ? err.message : 'Unable to run the selected model.'})
      }
    }
    const task = window.setTimeout(execute, 50)
    return () => {
      window.clearTimeout(task)
      controller.abort()
    }
  },[running,choice,input,unavailable,csv])
  const vector = unavailable ? undefined : features(input, source)
  const missing = vector?.filter(Number.isNaN).length ?? 0
  const checks = [
    ['Required columns','9 / 9 matched'],
    ['Institution profile',check.profile===undefined?'Unknown':input.id+' found'],
    ['Hourly timestamps',input.rows.length+' unique'],
    ['Weekly lag',Number.isFinite(check.weekly)?'Available':csv?'Missing':'Missing · trained default'],
    ['Previous hour',check.previous?'Available':'Missing'],
    ['LSTM window',check.count+' / 24 hours'],
  ]
  const actions = <div className="flex flex-wrap gap-3 max-sm:flex-col">
    {running ? <button className={secondary} onClick={()=>dispatch({type:'cancel'})}>Cancel</button> :
      <button className={result ? secondary : 'button-primary grow'} onClick={()=>dispatch({type:'start'})}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 2.5 13 8l-9 5.5Z" /></svg>
        {failure?'Retry Inference':result?'Run Again':'Run Inference'}
      </button>}
    {result && <button className="button-primary" onClick={() => onView(result)}>View prediction result</button>}
    {!running && <button className={secondary} onClick={onReview}>{csv?'Review File':'Review Selection'}</button>}
  </div>
  const announcement = <p role="status" aria-atomic="true" className={result ? 'mb-3 text-control text-highlight' : 'sr-only'}>
    {result && <>Forecast ready · {result.model}
      {!Number.isFinite(check.weekly) && result.model !== 'LSTM ensemble' && ' · The weekly value was missing. XGBoost used its trained default.'}
    </>}
  </p>
  const progress = running ? <div role="status" className="mb-4 flex items-center gap-3 text-highlight">
    <span aria-hidden="true" className="size-5 shrink-0 rounded-full border-2 border-highlight border-r-transparent motion-safe:animate-spin" />
    Running inference… {model}
  </div> : failure ? <div role="alert" className="mb-4 rounded-card border border-highlight/30 bg-page/40 p-3">
    <strong className="text-highlight">{failure.startsWith('Invalid prediction explanation') ? 'Explanation unavailable' : 'Inference failed'}</strong>
    <p className="mt-1 wrap-anywhere">{failure}</p>
    <p className="mt-1 text-support">Your input is unchanged. Retry or review your selection.</p>
  </div> :
    status === 'cancelled' ? <p role="status" className="mb-4 text-support">Inference cancelled. Your input is unchanged.</p> : null

  if (summary && !unavailable) return <section className={panel+' flex flex-col gap-5 md:min-h-[400px] md:p-6'}>
    <strong className="self-start rounded-control bg-selected px-6 py-1 text-caption uppercase text-highlight">
      {running?'Running':failure?'Failed':result?'Complete':status === 'cancelled'?'Cancelled':full?'Ready':'Fallback'}
    </strong>
    {!result && <div>
      <h2 className="text-metric">{failure?'Inference failed':running?'Running inference':full?'Model available':'XGBoost Fallback'}</h2>
      <p className="mt-3 text-support">{full?'Fusion 50/50 uses the LSTM ensemble and XGBoost.':'The LSTM needs 24 consecutive hours. XGBoost can use this history.'}</p>
    </div>}
    <div className="mt-auto">{progress}{announcement}{actions}</div>
  </section>

  return <div className="grid min-w-0 grid-cols-1 gap-[var(--panel-gap)]">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-subtitle">Feature validation</h2>
        <strong className="rounded-control bg-selected px-3 py-1 text-caption text-highlight">{unavailable?'Missing data':full?'Passed':'Fallback'}</strong>
      </div>
      <dl className="my-3 divide-y divide-main/10">
        {checks.map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-1 py-2">
          <dt className="text-support">{label}</dt><dd className="text-right font-bold wrap-anywhere">{value}</dd>
        </div>)}
      </dl>
      <p role="status" className="text-caption text-highlight">{unavailable || (missing ? 'XGBoost · '+missing+' of 25 features missing. The model uses its trained defaults.' : 'XGBoost · 25 features available')}</p>
      {unavailable && <button className={secondary+' mt-3'} onClick={onReview}>{csv?'Review File':'Review Selection'}</button>}
    </section>
    {!unavailable && <section className="panel min-w-0 border border-highlight/30 bg-selected/60">
      <label className="flex flex-wrap items-center justify-between gap-2 text-control text-highlight">
        {running ? 'Running inference…' : result ? 'Model used' : failure ? 'Inference failed' : 'Ready for inference'}
        <select aria-label="Model" className="form-control" value={choice} disabled={running} onChange={e=>{dispatch({type:'choose',choice:e.target.value as Model})}}>
          {modes.map(m=><option key={m} disabled={!full&&(m==='Fusion 50/50'||m==='LSTM ensemble')}>{m}</option>)}
        </select>
      </label>
      <h2 className="mt-3 text-subtitle text-highlight">{model}</h2>
      <p className="my-2 text-support">{!full?'The LSTM needs 24 consecutive hours. XGBoost handles gaps in the window.':model==='Fusion 50/50'?'LSTM and XGBoost each contribute 50%. All 24 hourly values are available.':'All 24 hourly values are available.'}</p>
      {progress}
      {announcement}{actions}
    </section>}
  </div>
}
