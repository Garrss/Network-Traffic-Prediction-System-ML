import type { Evaluation } from '../domain/evaluation'
import { count, decimal, nameOf, panel, signed } from './Comparison'

export function Intervals({report}:{report:Evaluation}) {
  return <>
    <section className={panel+' bg-selected'}>
      <h2 className="text-subtitle">Paired 95% intervals</h2>
      <p className="my-2 text-highlight">{report.days} days　/　Fusion minus reference</p>
      <p className="text-support">Negative values favor Fusion. Zero means no difference.</p>
    </section>
    <div className="grid gap-4 md:grid-cols-2">
      {(['mae','shortfall'] as const).map(key=>{
        const format = key==='mae' ? decimal : count
        const range = Math.max(...report.intervals.flatMap(p=>[Math.abs(p[key].low),Math.abs(p[key].high),Math.abs(p[key].delta)])) || 1
        const x = (v:number)=>(50+v/range*48)+'%'
        return <section key={key} className={panel}>
          <h3 className="text-subtitle">{key==='mae'?'MAE difference · GB per target':'Busy shortfall difference · GB'}</h3>
          {report.intervals.map(pair=>{
            const {low,high,delta} = pair[key]
            const color = high<0 ? 'bg-highlight' : 'bg-main'
            return <div className="mt-5" key={pair.reference}>
              <div className="flex justify-between"><strong>{nameOf(pair.reference)}</strong>
                <strong className={high<0?'text-highlight':''}>{signed(delta,format)}</strong></div>
              <div aria-hidden="true" className="relative my-3 h-6">
                <div className="absolute inset-x-0 top-3 border-t border-main/25" />
                <div className="absolute left-1/2 h-full border-l border-support" />
                <div className={'absolute top-[11px] h-1 '+color} style={{left:x(low),width:(high-low)/range*48+'%'}} />
                <div className={'absolute top-2 size-2.5 -translate-x-1/2 rounded-full '+color} style={{left:x(delta)}} />
              </div>
              <p className="text-caption text-support">95% interval　{signed(low,format)} to {signed(high,format)}</p>
            </div>
          })}
        </section>
      })}
    </div>
    <p className={panel}>An interval crossing zero is consistent with either forecast performing better. These comparisons use the same Shared Test targets.</p>
  </>
}

export function CpuReplay({report}:{report:Evaluation}) {
  const {cpu,operational,fallbacks} = report
  const rate = fallbacks/operational.targets*100
  return <>
    <section className={panel+' bg-selected'}>
      <h2 className="text-subtitle">CPU replay</h2>
      <p className="my-2 text-highlight">{count(cpu.batches)} hourly batches　/　{cpu.threads} threads</p>
      <p className="text-support">Processing time for each batch. Network and device time are excluded.</p>
    </section>
    <div className="grid gap-3 md:grid-cols-3">
      {([['Median batch time',cpu.median],['P95 batch time',cpu.p95],['Load and verify once',cpu.load]] as const).map(([label,value])=>
        <div className={panel} key={label}><p className="mb-2 text-support">{label}</p><strong className="text-metric">{value.toFixed(2)} ms</strong></div>)}
    </div>
    <section className={panel}>
      <h3 className="text-subtitle">{count(operational.targets)} institution-hours</h3>
      <p className="mt-2 text-support">{count(operational.targets-fallbacks)} complete histories　/　{count(fallbacks)} XGBoost fallbacks</p>
      <div className="my-4 h-3 overflow-hidden rounded-full bg-support"><div className="h-full bg-[#ff8048]" style={{width:100-rate+'%'}} /></div>
      <div className="flex justify-between"><span className="text-highlight">{(100-rate).toFixed(2)}% Fusion</span><span>{rate.toFixed(2)}% fallback</span></div>
    </section>
  </>
}
