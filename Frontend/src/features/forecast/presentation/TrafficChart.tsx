import { ChartTooltip } from '@/app/ChartTooltip'
import { useEffect, useRef, useState } from 'react'
import { amount, convert, HOUR, time, type Point, type Unit } from '../application/replay'

const series = [
  { key: 'observed', label: 'Observed', color: 'var(--color-main)' },
  { key: 'predicted', label: 'Forecast', color: 'var(--color-prediction)' },
  { key: 'previous', label: 'Baseline', color: 'var(--color-support)' },
] as const

interface Props {
  xgbOnly?: boolean
  onNext?: () => void
  onFilters: () => void
  points: Point[]
  unit: Unit
  onDetails: () => void
}

export function TrafficChart({ xgbOnly, onNext, onFilters, points, unit, onDetails }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 900, height: 264 })
  const [hover, setHover] = useState<number>()
  const [cursor, setCursor] = useState(points.length - 1)
  const target = points.at(-1)!
  const [pinned, setPinned] = useState(false)
  const selected = pinned ? target : hover === undefined ? undefined : points[hover]
  const revealed = target.observed !== undefined
  const missing = points.find(p => p.predicted === undefined)
  const dismiss = () => { setPinned(false); setHover(undefined) }
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [])

  const max = Math.max(0.0001, ...points.flatMap(p =>
    series.map(s => convert(p[s.key] ?? 0, unit))))
  const step = max * 1.07 / 4
  const left = width < 500 ? 46 : 58
  const gap = (width - left - 8) / 8.5
  const x = (i: number) => left + i * gap
  const bottom = height - 34
  const tickY = (i: number) => bottom - (bottom - 16) * i / 4
  const y = (bytes: number) => tickY(convert(bytes, unit) / step)
  return (
    <section className="panel border border-main/10 md:px-5" aria-labelledby="chart-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="chart-heading" className="text-subtitle">{unit === 'GB' ? 'Hourly traffic' : 'Average throughput'}</h2>
        <span className="text-caption text-support">{unit} / CEST</span>
      </div>
      <div className="my-3 flex flex-wrap gap-x-3 gap-y-2 text-xs text-support md:gap-x-6 md:text-caption">
        {series.map(s => <span className="flex items-center gap-1.5" key={s.key}>
          <span className="w-4 border-t-2 md:w-7" style={{borderColor:s.color,borderStyle:s.key==='previous'?'dashed':'solid'}} />
          {s.label}
        </span>)}
      </div>
      <div className="forecast-plot relative md:h-[226px]" ref={container} onPointerLeave={() => setHover(undefined)}>
        <svg width="100%" height="100%" role="img" aria-label={`Hourly observations, predictions and previous-hour values in ${unit}. Target ${time(target.ms)} CEST.`}>
          <rect x={x(8)-gap/2} y={10} width={gap} height={bottom-10} fill="var(--color-prediction)" opacity=".12" />
          {[0, 1, 2, 3, 4].map(i => (
            <g key={i}>
              <line x1={left} x2={width - 8} y1={tickY(i)} y2={tickY(i)} stroke="currentColor" opacity=".12" />
              <text x={left - 8} y={tickY(i) + 4} textAnchor="end" className="fill-support text-xs">
                {(step * i).toFixed(step < .001 ? 4 : 3)}
              </text>
            </g>
          ))}
          {series.map(s => {
            let connect = false
            const path = points.map((point, i) => {
              const value = point[s.key]
              if (value === undefined) { connect = false; return '' }
              const command = connect ? 'L' : 'M'
              connect = true
              return command + x(i) + ' ' + y(value)
            }).join(' ')
            return (
              <g key={s.key} fill={s.color}>
                <path d={path} fill="none" stroke={s.color} strokeWidth={s.key === 'previous' ? 1.4 : 2.5} strokeDasharray={s.key === 'previous' ? '4 4' : undefined} />
                {points.map((point, i) => {
                  const value = point[s.key]
                  return value === undefined || s.key === 'previous' ? null : (
                    <circle key={i} cx={x(i)} cy={y(value)} r={i === 8 && s.key === (revealed ? 'observed' : 'predicted') ? 6 : i === hover ? 5 : 3.5} stroke="var(--color-panel)" />
                  )
                })}
              </g>
            )
          })}
          {points.map((point, i) => (
            <g key={i}>
              {i % (gap < 21 ? 4 : gap < 40 ? 2 : 1) === 0 && (
                <text x={i === 8 && gap < 40 ? width - 2 : x(i)} y={height - 11} textAnchor={i === 8 && gap < 40 ? 'end' : 'middle'}
                  className={i === 8 ? 'fill-highlight text-xs font-bold' : 'fill-support text-xs'}>{time(point.ms)}</text>
              )}
            </g>
          ))}
        </svg>
        <div role="group" aria-label="Hourly values. Use left and right arrows to inspect hours.">
          {points.map((point, i) => (
            <button key={i} type="button" tabIndex={cursor === i ? 0 : -1}
              className="absolute top-0 h-full rounded-control focus-visible:-outline-offset-2 cursor-pointer"
              style={{ left: Math.max(0,x(i)-gap/2), width: Math.min(gap,x(i)+gap/2) }}
              aria-label={time(point.ms) + (i === points.length - 1 && !revealed ? ' forecast details' : ' hourly values')}
              aria-describedby={hover === i ? 'traffic-tip' : undefined}
              data-forecast-target={i === 8 || undefined}
              onPointerEnter={() => { if (!pinned) setHover(i) }}
              onFocus={() => { setPinned(false); setCursor(i); setHover(i) }}
              onBlur={() => setHover(undefined)}
              onClick={() => {
                if (i === 8 && !revealed) onDetails()
                else { setPinned(false); setHover(i) }
              }}
              onKeyDown={event => {
                const last = points.length - 1
                const next = { ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(last, i + 1), Home: 0, End: last }
                if (!Object.hasOwn(next, event.key)) return
                event.preventDefault()
                const index = next[event.key as keyof typeof next]
                setHover(index)
                event.currentTarget.parentElement?.querySelectorAll('button')[index]?.focus()
              }} />
          ))}
        </div>
        {selected && (
          <ChartTooltip id="traffic-tip" onDismiss={dismiss} className="top-1 w-56 border-highlight/70"
            style={pinned || hover! <= 4 ? { right: '5%' } : { left: '5%' }}>
            <strong className="text-highlight">{time(selected.ms)} CEST / {selected.predicted === undefined ? 'Missing' : xgbOnly || selected.fallback ? 'XGBoost' : 'Fusion'}</strong>
            {(['predicted','previous','observed'] as const).map(key => {
              const value = selected[key]
              return <div key={key} className="mt-1 flex justify-between gap-3 text-support">
                {{predicted:'Forecast', previous:'Baseline', observed:'Actual'}[key]}
                <span className="text-main">{value !== undefined ? amount(value,unit)+' '+unit : selected === target ? 'Hidden' : '—'}</span>
              </div>
            })}
          </ChartTooltip>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-caption text-support">
        <p>{missing ? time(missing.ms)+' missing · Line interrupted' :
          (revealed ? 'Observed at ' : 'Actual hidden until ') + time(target.ms+HOUR)+' CEST'}</p>
        <div className="grid w-full grid-cols-2 gap-2 @min-[36rem]:flex @min-[36rem]:w-auto">
          <button className="form-control order-last cursor-pointer px-2 text-control @min-[36rem]:order-first"
            aria-pressed={pinned} onClick={() => pinned ? dismiss() : setPinned(true)}>
            {pinned ? 'Hide tooltip' : 'Inspect target'}
          </button>
          {revealed ? <button className="form-control cursor-pointer text-control" onClick={onNext ?? onFilters}>
            {onNext ? 'Next target' : 'Edit filters'}
          </button> : <button data-details className="form-control cursor-pointer text-control" aria-keyshortcuts="F" onClick={onDetails}>Details</button>}
        </div>
      </div>
    </section>
  )
}
