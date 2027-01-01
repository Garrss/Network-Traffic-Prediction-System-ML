import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getJson, useRemote } from '@/app/Remote'
import type { Evaluation } from '../domain/evaluation'
import { reportState } from '../application/reportState'
import { MetricDefinitions } from './MetricDefinitions'
import { Comparison, count, panel, toggle, type Sort } from './Comparison'
import { Intervals, CpuReplay } from './Diagnostics'

const load = (signal:AbortSignal) => getJson<Evaluation | null>('/evaluations/models',signal)
const local = async () => (await import('../infrastructure/report.json')).default
type Header = {header:HTMLDivElement | null}

export function EvaluationPage({header}:Header) {
  const [saved,setSaved] = useState(false)
  const [attempt,setAttempt] = useState(0)
  return <><Report key={attempt} header={header} saved={saved} switchSource={()=>setSaved(!saved)} reload={()=>setAttempt(a=>a+1)} />{footer}</>
}

const footer = <footer className="text-caption text-support">CESNET-TimeSeries24　/　1-hour forecasts</footer>

function Report({header,saved,switchSource,reload}:Header & {saved:boolean; switchSource:()=>void; reload:()=>void}) {
  const {data,retry} = useRemote(saved ? local : load,'evaluation')
  if (data===undefined && !retry) return <section role="status" className={panel}>
    <h2 className="text-subtitle">Loading scores…</h2>
    {[100,80,60,100,80,60].map((width,i)=><div key={i} className="mt-5 h-5 rounded-control bg-main/10 motion-safe:animate-pulse" style={{width:width+'%'}} />)}
  </section>
  const state = reportState(data ?? null)
  if (!data || state!=='ready') return <section className={panel+' grid gap-5'} role="alert">
    <h2 className="text-subtitle">{retry?'Could not load scores':state==='empty'?'No results available':'Incomplete evaluation'}</h2>
    <p className="text-support">{retry?'The evaluation service did not respond. Try again in a moment.':state==='empty'
      ? 'The report contains no evaluation scores. Reload when results are available.'
      : 'Some scores or intervals are missing. Reload the full report before comparing forecasts.'}</p>
    <div className="flex flex-wrap gap-3">
      <button className="button-primary" onClick={retry ?? reload}>{retry?'Try again':'Reload report'}</button>
      {retry && <button className={toggle} onClick={switchSource}>{saved?'Reconnect to service':'Open saved report'}</button>}
    </div>
  </section>
  return <>
    {saved && <div className="flex flex-wrap justify-between gap-2 text-caption text-highlight">Saved report · Local dataset
      <button className="cursor-pointer underline" onClick={switchSource}>Reconnect to service</button>
    </div>}
    <Results header={header} report={data} />
  </>
}

type View = 'results' | 'guide' | 'diagnostics'
function Results({header,report}:Header & {report:Evaluation}) {
  const [operational,setOperational] = useState(false)
  const [view,setView] = useState<View>('results')
  const [sort,setSort] = useState<Sort>('mae')
  const opener = useRef<'guide' | 'diagnostics'>('guide')
  const guide = useRef<HTMLButtonElement>(null)
  const diagnostics = useRef<HTMLButtonElement>(null)
  const data = operational ? report.operational : report.shared
  const label = operational ? 'Operational Test' : 'Shared Test'
  function open(next:View) {
    setView(next)
    window.scrollTo(0,0)
    requestAnimationFrame(()=>{
      if (next==='results') (opener.current==='guide' ? guide : diagnostics).current?.focus()
      else document.querySelector<HTMLElement>('#evaluation-detail')?.focus({preventScroll:true})
    })
  }
  useEffect(()=>{
    if(view==='results') return
    function escape(event:KeyboardEvent) {
      if(event.key==='Escape' && !document.querySelector('dialog[open]')) open('results')
    }
    window.addEventListener('keydown',escape)
    return ()=>window.removeEventListener('keydown',escape)
  },[view])
  return <div className="grid min-w-0 grid-cols-1 gap-4">
    {header && createPortal(<button ref={guide} className={toggle+' md:min-w-[134px]'}
      onClick={()=>{opener.current='guide'; open(view==='guide'?'results':'guide')}}>
      {view==='guide'?'Close':<><span className="md:hidden">Guide</span><span className="max-md:hidden">Metric guide</span></>}
    </button>,header)}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Test population" className="grid w-full grid-cols-2 gap-2 md:w-auto">
        {[false,true].map(op=><button key={String(op)} aria-pressed={operational===op}
          className={toggle+' px-1 md:min-w-[164px]'} onClick={()=>{setOperational(op);setView('results')}}>{op?'Operational Test':'Shared Test'}</button>)}
      </div>
      <span className="text-caption text-support">3 Jun – 14 Jul 2024　/　Europe/Prague</span>
    </div>
    {view==='results'?<>
      <section className="relative grid items-center gap-3 overflow-hidden rounded-panel border border-highlight/35 bg-[#291d18] p-4 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-[#ff8048] md:min-h-28 md:grid-cols-[1fr_1.45fr_auto]">
        <div aria-live="polite">
          <p className="text-xs font-bold uppercase text-highlight">{operational?'Operational':'Shared'} coverage</p>
          <h2 className="my-1 text-2xl font-bold @min-[55rem]:text-3xl">{count(data.targets)} targets</h2>
          <p className="text-caption text-support">{data.institutions} institutions　/　{count(data.busy)} busy targets</p>
        </div>
        <div>
          <strong className="text-base">{operational?count(report.fallbacks)+' XGBoost fallbacks':'Six forecasts on identical targets'}</strong>
          <p className="mt-1 text-caption text-support max-md:hidden">{operational?'Includes incomplete 24-hour histories.':'Only complete 24-hour histories.'}</p>
        </div>
        <button ref={diagnostics} className="button-primary justify-self-start px-6" onClick={()=>{opener.current='diagnostics';open('diagnostics')}}>
          {operational?'CPU replay':'Paired intervals'}
        </button>
      </section>
      <Comparison data={data} sort={sort} onSort={setSort} />
      <section className={panel+' md:min-h-24'}>
        <h2 className="mb-2 text-base font-bold">How to interpret busy hours</h2>
        <p className="text-support">Each institution uses its own training P95. Shortfall sums traffic above the raw forecast before any reservation margin.</p>
      </section>
    </>:<div id="evaluation-detail" tabIndex={-1} className="grid gap-4 outline-none">
      {view==='guide'?<MetricDefinitions operational={operational}/>:operational?<CpuReplay report={report}/>:<Intervals report={report}/>}
      <button className={toggle} onClick={()=>open('results')}>Back to {label}</button>
    </div>}

  </div>
}
