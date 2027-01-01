import { useSession } from '../../automation/presentation/SessionProvider'
import { comparison } from '../../forecast/application/comparison'
import { PredictionModes } from './PredictionModes'
import { Summary, TrafficHistory } from './TrafficHistory'
import { Dialog } from '@/app/Dialog'
import { PredictionResult, type Unit } from './PredictionResult'
import { sensitivity } from '../application/explanation'
import { inferHistorical } from '../infrastructure/inference'
import { ScenarioMenu, type Scenario } from './Scenarios'
import { transition, type Run, type Prediction } from '../application/run'
import { getJson, useRemote } from '@/app/Remote'
import { useMemo, useEffect, useReducer, useRef, useState } from 'react'
import { date, time } from '@/features/forecast/application/replay'
import { columns, features, HOUR, readCSV, toCSV, validate, type Input, type Model } from '../application/input'
import { historical, institutions, observed, splitWindow } from '../infrastructure/historical'

const initial = '2024-07-10T12:00'
const examples = ['Complete history', 'Gap in history', 'Missing last value']
const panel = 'panel min-w-0 border border-main/10 max-md:p-4'
const secondary = 'button-secondary'
const modes: Model[] = ['Auto','Fusion 50/50','XGBoost','LSTM ensemble']
const utc = (ms:number) => new Date(ms).toISOString().slice(11,16)
const template = toCSV(historical('128',Date.parse(initial+'Z')))
const format = (v:number) => v.toLocaleString('en-US')

function TemplateColumns({ split = false }: { split?: boolean }) {
  const values = template.split('\n').at(-1)!.split(',')
  const table = (start: number, end: number) => (
    <table className="w-full table-fixed text-left text-caption">
      <thead className="text-highlight"><tr><th>Column</th><th className="text-right">Example</th></tr></thead>
      <tbody>{columns.slice(start, end).map((key, i) =>
        <tr key={key} className="border-t border-main/10">
          <td className="py-2 wrap-anywhere">{key}</td>
          <td className="text-right tabular-nums wrap-anywhere">{values[start + i]}</td>
        </tr>)}</tbody>
    </table>
  )
  if (!split) return table(0, columns.length)
  return <div className="my-3">
    <div className="hidden items-start gap-8 @min-[52rem]:grid @min-[52rem]:grid-cols-2">
      {table(0,5)}{table(5,columns.length)}
    </div>
    <div className="@min-[52rem]:hidden">{table(0,columns.length)}</div>
  </div>
}

function Template() {
  const dialog = useRef<HTMLDialogElement>(null)
  return <section className={panel + ' relative'}>
    <h2 className="text-subtitle">CSV template</h2>
    <p className="mt-1 text-support">9 columns · Hourly UTC · 168 hours recommended</p>
    <TemplateColumns split />
    <p className="text-caption text-support">Use unique hourly timestamps and raw bytes. Include the previous hour and the same hour last week. Leave the forecast hour out.</p>
    <button className="button-secondary mt-4 w-full md:absolute md:top-3 md:right-4 md:mt-0 md:w-auto"
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>Preview Template</button>
    <Dialog ref={dialog} className="panel m-auto w-[min(95%,31rem)]" aria-labelledby="template-title">
      <h2 id="template-title" className="mb-3 text-subtitle">CSV template</h2>
      <TemplateColumns />
      <form method="dialog" className="mt-4 flex flex-wrap justify-between gap-2">
        <a className="button-secondary" download="128_complete.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(template)}>Download Template</a>
        <button className="button-primary">Close</button>
      </form>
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
  const { session }=useSession()
  const params = new URLSearchParams(query)
  const institution = params.get('institution') ?? ''
  const hour = Number(params.get('target'))
  const fromChart = /^\d{1,9}$/.test(institution) && hour >= Date.parse('2024-06-02T22:00Z')
    && hour < Date.parse('2024-07-14T22:00Z') && hour % HOUR === 0
  const options = fromChart && !institutions.includes(institution) ? [institution, ...institutions] : institutions
  const [showModes,setShowModes] = useState(params.has('replay'))
  const [csv,setCsv] = useState(false)
  const [unit, setUnit] = useState<Unit>('MB')
  const [prediction, setPrediction] = useState<Prediction>()
  const [id,setId] = useState(fromChart ? institution : '241')
  const [stamp,setStamp] = useState(fromChart ? new Date(hour).toISOString().slice(0,16) : initial)
  const [file,setFile] = useState<{name:string;input:Input}>()
  const [error,setError] = useState('')
  const [scenario,setScenario] = useState<Scenario>()
  const [revision,refresh] = useReducer((n: number) => n + 1, 0)
  const fileInput = useRef<HTMLInputElement>(null)
  const editor = useRef<HTMLDialogElement>(null)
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
      setId(next === 'gap' ? '8' : next === 'ready' ? '128' : '241')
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
  const linked=!csv && session && !session.source.csv && session.institution===id ? session : undefined
  const released=linked?comparison(linked).points.find(p=>p.time===target)?.actual:undefined
  const actual = remote ? data?.actual : input && !csv ? observed(input) : undefined

  async function upload(f:File) {
    setPrediction(undefined)
    setScenario(undefined)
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

  function reset() {
    setPrediction(undefined)
    setScenario(undefined)
    refresh()
    requestAnimationFrame(() => document.querySelector<HTMLElement>('#input-source [aria-pressed=true]')?.focus())
  }

  function switchSource(next: boolean) {
    if (csv === next && !prediction) return
    ++request.current
    setBusy(false)
    setCsv(next)
    reset()
  }

  return <div className="playground grid min-w-0 grid-cols-1 gap-4" data-source={csv ? 'csv' : 'history'}>
    <div className="flex flex-wrap items-center justify-between gap-2 max-md:contents">
      <div id="input-source" className="grid w-full grid-cols-2 gap-2 md:max-w-[21.5rem]" role="group" aria-label="Input source">
        {['Historical Data','Upload CSV'].map((label,i) =>
          <button key={label} aria-pressed={csv === Boolean(i)} onClick={() => switchSource(Boolean(i))}
            className="form-control flex cursor-pointer items-center justify-center gap-2 px-1 text-control hover:bg-panel aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight">
            {i === 1 && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 13V2m-5 5 5-5M10 2l5 5M3 12v5h14v-5" /></svg>}
            {label}
          </button>)}
      </div>
      <button className="button-primary" onClick={()=>setShowModes(true)}>Prediction modes</button>
      {showModes && <PredictionModes existing={csv?file:undefined} close={()=>setShowModes(false)} history={()=>{setShowModes(false);switchSource(false)}}/>}
      {(!csv || input) && <label className="flex items-center gap-2 text-caption text-support max-md:order-last max-md:justify-between">
        <span className="md:hidden">Forecast unit</span>
        <span className="max-md:hidden">1-hour forecast　/　{unit === 'Mbps' ? 'Average' : 'Decimal'}</span>
        <select className="cursor-pointer bg-page py-1 text-main max-md:min-h-touch max-md:rounded-control max-md:bg-input max-md:px-3" aria-label="Result unit" value={unit} onChange={event => setUnit(event.target.value as Unit)}>
          <option>MB</option><option>GB</option><option>Mbps</option>
        </select>
      </label>}
    </div>
    {prediction && input ? <PredictionResult unit={unit} input={input} result={prediction} actual={linked?released:actual} csv={csv} onNew={reset} />
      : remote && status ? <>{status}<button className={secondary} onClick={() => editor.current?.showModal()}>Edit selection</button></>
      : input ? <Inference key={revision + ':' + (csv ? request.current : id + stamp)}
        input={input} actual={actual} csv={csv} filename={file?.name} unit={unit}
        onReplace={upload} onEdit={() => editor.current?.showModal()} onScenario={selectScenario} onView={setPrediction}
        initialChoice={fromChart && hour===target && institution===id && !csv && params.get('model')==='XGBoost'?'XGBoost':'Auto'}
        simulateFailure={scenario === 'failure'} onRemove={() => { setFile(undefined); reset() }} />
      : csv ? <>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <div className="grid min-w-0 grid-cols-1 content-start gap-4">
          <section className="rounded-panel border border-highlight/30 bg-selected/50 p-6 text-center md:py-7" onDragOver={e=>e.preventDefault()} onDrop={e=>{
            e.preventDefault()
            const files=e.dataTransfer.files
            if(files.length===1) void upload(files[0]!)
            else {request.current++;setBusy(false);setFile(undefined);setError('Choose one CSV file.')}
          }}>
            <svg aria-hidden="true" className="mx-auto mb-3 mt-2 size-9 text-prediction" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V2m-6 6 6-6 6 6M2 15v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5" />
            </svg>
            <h2 className="text-subtitle wrap-anywhere"><span className="md:hidden">Choose an hourly CSV</span><span className="max-md:hidden">Drop your hourly CSV here</span></h2>
            <p className="my-2 text-support">One CESNET institution per file · Up to 5 MB</p>
            <div className="flex justify-center max-md:mt-4">
              <label className="button-primary relative min-w-44 overflow-hidden hover:bg-action-hover focus-within:ring-2 focus-within:ring-focus">
                {busy?'Reading CSV…':'Choose CSV'}
                <input ref={fileInput} type="file" accept=".csv,text/csv" disabled={busy}
                  className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={event=>{
                    const selected = event.target.files?.[0]
                    if (selected) void upload(selected)
                    event.target.value=''
                  }} />
              </label>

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
          <section className={panel}>
            <h2 className="mb-3 text-subtitle">Try a sample file</h2>
            <div className="grid gap-2 md:grid-cols-3">{examples.map((label,i)=><button key={label} className={secondary} disabled={busy} onClick={()=>sample(i)}>{label}</button>)}</div>
          </section>
          </div>
          <Template />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-caption text-support">Your file stays in this browser. The forecast starts after the last observation.</p>
          <ScenarioMenu onSelect={selectScenario} />
        </div>
      </> : <button className={secondary} onClick={() => editor.current?.showModal()}>Choose a valid date and hour</button>}
    <Dialog ref={editor} onClose={event => event.currentTarget.querySelector("form")?.reset()} className="panel m-auto w-[min(30rem,94%)]" aria-label="Historical selection">
      <form method="dialog" onSubmit={event => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        editor.current?.close()
        setId(String(fields.get('institution')))
        setStamp(fields.get('day') + 'T' + fields.get('hour'))
        reset()
      }} key={id+stamp+revision}>
          <h2 className="mb-3 text-subtitle">Historical selection</h2>
          <p className="mb-3 text-support">Choose the first hour to forecast. Only earlier observations are used.</p>
          <label className="grid gap-1 text-support">Institution
            <select name="institution" className="form-control" defaultValue={id}>
              {options.map(k=><option key={k} value={k}>Institution {k}</option>)}
            </select>
          </label>
          <div className="my-3 flex flex-wrap gap-3 text-support">
            <label className="grid min-w-[9rem] flex-1 gap-1">Target date
              <input type="date" className="form-control w-full min-w-0" min="2024-06-02" max="2024-07-14" name="day" required defaultValue={stamp.split("T")[0]} />
            </label>
            <label className="grid gap-1">Hour · UTC
              <select className="form-control" name="hour" defaultValue={stamp.split("T")[1]}>
                {Array.from({length:24},(_,i)=><option key={i}>{String(i).padStart(2,'0')}:00</option>)}
              </select>
            </label>
          </div>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={secondary} onClick={() => editor.current?.close()}>Cancel</button>
          <button className="button-primary">Apply selection</button>
        </div>
      </form>
    </Dialog>
  </div>
}

interface InferenceProps {
  initialChoice:Model
  input: Input
  csv: boolean
  filename?: string
  actual?: number
  unit: Unit
  simulateFailure: boolean
  onView: (result: Prediction) => void
  onReplace: (file: File) => void
  onEdit: () => void
  onScenario: (scenario: Scenario) => void
  onRemove: () => void
}

function Inference({ initialChoice,onView, actual, input, csv, filename, unit, simulateFailure, onReplace, onEdit, onScenario, onRemove }: InferenceProps) {
  const {session}=useSession()
  const source = csv ? 'csv' : 'historical'
  // Both the historical API and CSV inference require the weekly observation.
  const check = validate(input)
  const initialRun: Run = simulateFailure
    ? { status: 'failed', choice: 'Auto', message: 'Simulated failure. Your selection is saved. Retry to run inference.' }
    : { status: 'ready', choice: initialChoice }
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
    ['Weekly lag',Number.isFinite(check.weekly)?'Available':'Missing'],
    ['Previous hour',check.previous?'Available':'Missing'],
    ['LSTM window',check.count+' / 24 hours'],
  ]

  const select = (choice: Model) => dispatch({ type: 'choose', choice })
  const invalid = failure.startsWith('Invalid prediction explanation')
  const ready = !running && !failure && !unavailable
  const label = choice === 'Auto' ? 'Auto selected ' + model : model
  return <>
    <Summary input={input} model={unavailable ? 'Missing data' : model} count={check.count} onEdit={!csv && ready ? onEdit : undefined}>
      {unavailable || failure
        ? <button className="form-control cursor-pointer text-control" onClick={csv ? onRemove : failure ? () => select(choice) : onEdit}>
            {csv ? 'Remove file' : failure ? 'New prediction' : 'Edit selection'}
          </button>
        : <button className={running || result ? 'form-control cursor-pointer text-control' : 'button-primary'}
            onClick={() => dispatch({ type: running ? 'cancel' : 'start' })}>
            {running ? 'Cancel' : result ? 'Run Again' : 'Run Inference'}
          </button>}
    </Summary>
    {!csv && !session && ready && choice!=='LSTM ensemble' && <a className="button-secondary justify-self-start"
      href={'#traffic-forecast?setup&institution='+input.id+'&target='+input.target+'&policy='+(choice==='XGBoost'?1:5)}>Open historical scheduling</a>}
    <div role="status" aria-atomic="true" className={result || status === 'cancelled' ? panel : 'sr-only'}>
      {result && <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-control text-highlight">Forecast ready · {(result.bytes/1e6).toFixed(3)} MB · {result.model}
          {!Number.isFinite(check.weekly) && result.model !== 'LSTM ensemble' && ' · The weekly value was missing. XGBoost used its trained default.'}
        </p>
        <button className="button-primary" onClick={() => onView(result)}>View prediction result</button>
      </div>}
      {status === 'cancelled' && 'Inference cancelled. Your input is unchanged.'}
    </div>
    {running ? <section className={panel} role="status">
      <h2 className="text-subtitle">Running inference…</h2>
      <p className="mt-2 text-support">{csv ? 'Calculating local sensitivity in this browser.' : 'Calculating the forecast and weighted effects for this hour.'}</p>
      <div className="my-8 grid gap-3 motion-safe:animate-pulse" aria-hidden="true">
        {[96,70,82].map(width => <span key={width} className="h-2.5 rounded-full bg-support/30" style={{ width: width + '%' }} />)}
      </div>
    </section> : failure ? <section role="alert" className={panel}>
      <h2 className="text-subtitle">{invalid ? 'Invalid forecast explanation' : 'Inference failed'}</h2>
      <p className="mt-2 text-support">{invalid ? 'The feature effects could not be verified against the forecast. Check the selected model and retry.' : failure}</p>
      <p className="mb-6 text-support">Your input is unchanged.</p>
      <button className="button-primary" onClick={() => dispatch({type:'start'})}>Retry Inference</button>
    </section> : <>
      <TrafficHistory input={input} sequence={check.sequence} filename={csv ? filename : undefined} unit={unit} />
      <section className={panel}>
        <h2 className="text-subtitle">{unavailable ? 'Feature validation failed' : label}</h2>
        <p className="mt-2 mb-4 text-support" role={unavailable ? 'alert' : undefined}>
          {unavailable || (!full ? 'The LSTM needs 24 consecutive hours. XGBoost handles gaps in this history.'
            : model === 'Fusion 50/50' ? 'The last 24 hours are complete. XGBoost and the LSTM ensemble each contribute 50%.'
            : 'All 24 hours are available. ' + model + ' supplies the full forecast.')}
        </p>
        {!unavailable && (csv ? <button className="button-primary w-full" onClick={() => dispatch({type:'start'})}>Run local sensitivity</button>
          : <div className="grid grid-cols-2 gap-2 @min-[38rem]:grid-cols-4">
            {(['XGBoost','LSTM ensemble'] as const).map(m => <button key={m} disabled={m === 'LSTM ensemble' && !full}
              className="form-control cursor-pointer px-1 text-control aria-pressed:border-highlight aria-pressed:text-highlight"
              aria-pressed={choice === m} onClick={() => select(choice === m ? 'Auto' : m)}>{m}</button>)}
            <button className="form-control cursor-pointer text-control" onClick={() => onScenario(full ? 'gap' : 'ready')}>{full ? 'Gap example' : 'Complete history'}</button>
            <button className="form-control cursor-pointer text-control" onClick={() => onScenario('failure')}>Error example</button>
          </div>)}
      </section>
      <details className="border-t border-main/10 text-caption text-support" open={unavailable ? true : undefined}>
        <summary className="min-h-touch cursor-pointer py-3 text-control">Feature validation · {unavailable ? 'Review input' : full ? 'Passed' : 'Fallback'} / Model selection</summary>
        <dl className="my-3 divide-y divide-main/10">{checks.map(([key,value]) => <div className="flex flex-wrap justify-between gap-1 py-2" key={key}>
          <dt className="text-support">{key}</dt><dd className="font-bold wrap-anywhere">{value}</dd>
        </div>)}</dl>
        {!unavailable && <>
          <p className="mb-3 text-highlight">{missing ? missing + ' of 25 features missing. XGBoost uses trained defaults.' : 'XGBoost · 25 features available'}</p>
          <label className="flex flex-wrap items-center justify-between gap-2">Model
            <select className="form-control" aria-label="Model" value={choice} onChange={event => select(event.target.value as Model)}>
              {modes.map(m => <option key={m} disabled={!full && (m === 'Fusion 50/50' || m === 'LSTM ensemble')}>{m}</option>)}
            </select>
          </label>
        </>}
        {input.rows.length > 0 && <Preview input={input} />}
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <ScenarioMenu onSelect={onScenario} />
        {csv && <>
          <label className="button-secondary relative overflow-hidden focus-within:ring-2 focus-within:ring-focus">Replace file
            <input type="file" accept=".csv,text/csv" className="absolute inset-0 size-full cursor-pointer opacity-0"
              onChange={event => { const next = event.target.files?.[0]; if (next) onReplace(next) }} />
          </label>
          {!unavailable && <button className={secondary} onClick={onRemove}>Remove file</button>}
        </>}
      </div>
    </>}
  </>
}
