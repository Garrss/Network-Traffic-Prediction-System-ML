import { useState, type ReactNode } from 'react'
import { convert, date } from '@/features/forecast/application/replay'
import { HOUR, type Input } from '../application/input'
import type { Unit } from './PredictionResult'

type SummaryProps = {
  input: Input
  model: string
  count: number
  children: ReactNode
  onEdit?: () => void
}

export function Summary({ input, model, count, children, onEdit }: SummaryProps) {
  const stamp = new Date(input.target)
  const day = stamp.toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' })
  const local = stamp.toLocaleTimeString('en-GB', { timeZone: 'Europe/Prague', timeZoneName: 'short', hour: '2-digit', minute: '2-digit' })
  const selection = <>
    <strong className="text-base">Institution {input.id} <span className="mx-1 text-support">/</span> {day}{onEdit && <span aria-hidden="true" className="ml-2 text-caption text-highlight">⌄</span>}</strong>
    <span className="mt-1 block text-support">{stamp.toISOString().slice(11,16)} UTC　·　{date(input.target) !== day && date(input.target)} {local}</span>
  </>
  return <section aria-label="Prediction summary" className="panel grid grid-cols-[1fr_auto] items-center gap-3 border border-main/10 max-md:p-4 @min-[38rem]:grid-cols-[1fr_auto_auto] @min-[48rem]:gap-x-12">
    <div className="col-span-2 min-w-0 wrap-anywhere @min-[38rem]:col-span-1">
      {onEdit ? <button className="cursor-pointer text-left hover:text-highlight" onClick={onEdit} aria-haspopup="dialog" aria-label="Edit selection">
        {selection}
      </button> : selection}
    </div>
    <div className="min-w-0">
      <strong className="text-highlight">{model}</strong>
      <p className="mt-1 text-caption text-support">{count} of 24 hours</p>
    </div>
    {children}
  </section>
}

export function TrafficHistory({ input, sequence, filename, unit }: {
  input: Input; sequence: number[]; filename?: string; unit: Unit
}) {
  const [active, setActive] = useState<number>()
  const values = sequence.map(n => unit === 'MB' ? n / 1e6 : convert(n, unit))
  const max = Math.max(0, ...values.filter(Number.isFinite))
  const step = max ? 10 ** Math.floor(Math.log10(max)) / 10 : 1
  const scale = Math.max(step, Math.ceil(max / step) * step)
  const hour = (i: number) => new Date(input.target - (24 - i) * HOUR).toISOString().slice(11,13)
  const label = (i: number) => hour(i) + ':00 UTC · ' + (Number.isFinite(values[i])
    ? values[i]!.toFixed(unit === 'MB' ? 3 : 6) + ' ' + unit : 'Missing')
  return <section className="panel min-w-0 border border-main/10 max-md:p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-subtitle wrap-anywhere">{filename ?? 'Observed traffic'}</h2>
      <span className="text-caption text-support">{unit}</span>
    </div>
    <p className="mt-1 text-support">{active === undefined
      ? 'Previous 24 hours　·　UTC' + (filename ? '　·　' + input.rows.length + ' rows' : '')
      : label(active)}</p>
    <div className="mt-5 mb-7 flex h-32 gap-2 md:h-36">
      <div className="-my-2 flex flex-col justify-between text-right text-xs text-support">
        {[scale, scale / 2, 0].map(n => <span key={n}>{Number(n.toPrecision(3))}</span>)}
      </div>
      <div className="relative flex min-w-0 flex-1 border-y border-main/10 before:absolute before:top-1/2 before:w-full before:border-t before:border-main/10"
        role="group" aria-label="Previous 24 hours. Use left and right arrow keys to inspect traffic." onPointerLeave={() => setActive(undefined)}>
        {values.map((n, i) => <button key={i} type="button" aria-label={label(i)}
          tabIndex={i === 23 ? 0 : -1}
          className="relative flex flex-1 cursor-pointer items-end justify-center hover:bg-main/10 focus-visible:bg-main/10"
          onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}
          onBlur={() => setActive(undefined)} onKeyDown={event => {
            if (event.key === 'Escape') setActive(undefined)
            if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
            event.preventDefault()
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? 23 : i + (event.key === 'ArrowLeft' ? -1 : 1)
            event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
          }}>
          {Number.isFinite(n)
            ? <span className={'w-[76%] rounded-t-sm ' + (i === 23 || i === active ? 'bg-prediction' : 'bg-support')}
              style={{ height: n / scale * 100 + '%' }} />
            : <span className="absolute bottom-0 text-highlight">×</span>}
        </button>)}
        {[0,6,12,18,23].map(i => <span key={'tick-'+i} aria-hidden="true"
          className="absolute -translate-x-1/2 top-full mt-2 text-xs text-support"
          style={{left:(i+0.5)/24*100+'%'}}>{hour(i)}</span>)}
      </div>
    </div>
  </section>
}
