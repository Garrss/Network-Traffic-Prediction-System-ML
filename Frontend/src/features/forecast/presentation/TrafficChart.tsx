import { ChartTooltip } from '@/app/ChartTooltip'
import { useEffect, useRef, useState } from 'react'
import { amount, convert, date, HOUR, time, type Point, type Unit } from '../application/replay'

const series = [
  { key: 'observed', label: 'Observed', color: 'var(--color-main)' },
  { key: 'predicted', label: 'Forecast', color: 'var(--color-prediction)' },
  { key: 'previous', label: 'Previous hour', color: 'var(--color-support)' },
] as const

interface Props {
  institution: string
  points: Point[]
  unit: Unit
  onDetails: () => void
}

export function TrafficChart({ institution, points, unit, onDetails }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [{ width, height }, setSize] = useState({ width: 900, height: 264 })
  const [hover, setHover] = useState<number>()
  const [cursor, setCursor] = useState(points.length - 1)
  const target = points.at(-1)!
  const selected = hover === undefined ? undefined : points[hover]
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [])

  const max = Math.max(0.0001, ...points.flatMap(p =>
    series.map(s => convert(p[s.key] ?? 0, unit))))
  const magnitude = 10 ** Math.floor(Math.log10(max / 4))
  const step = [1, 2, 2.5, 5, 10].find(n => n * magnitude * 4 >= max)! * magnitude
  const left = width < 500 ? 46 : 58
  const gap = (width - left - 8) / 8.5
  const x = (i: number) => left + i * gap
  const bottom = height - 34
  const tickY = (i: number) => bottom - (bottom - 34) * i / 4
  const y = (bytes: number) => tickY(convert(bytes, unit) / step)
  const mixed = points.some(p => p.predicted !== undefined && p.fallback !== target.fallback)
  const modelLabel = mixed ? 'Forecast' : target.fallback ? 'XGBoost forecast' : 'Fusion forecast'

  return (
    <section className="panel border border-main/10 pt-3 pb-1 md:px-5 desktop:pt-1" aria-labelledby="chart-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="mr-auto flex items-baseline gap-3">
          <h2 id="chart-heading" className="text-subtitle">{unit === 'GB' ? 'Hourly traffic volume' : 'Average traffic rate'}</h2>
          <span className="text-caption text-support">{unit}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-support md:gap-x-6 desktop:gap-x-12 @max-[53rem]:order-last @max-[53rem]:w-full">
          {series.map(s => (
            <span className="flex items-center gap-2" key={s.key}>
              <span className="w-5 border-t-2 md:w-8" style={{ borderColor: s.color, borderStyle: s.key === 'previous' ? 'dashed' : 'solid' }} />
              {s.key === 'predicted' ? modelLabel : s.label}
            </span>
          ))}
        </div>
        <a href={'#prediction-playground?institution=' + encodeURIComponent(institution) + '&target=' + target.ms}
          className="button-secondary">
          Open in Playground <span aria-hidden="true" className="text-lg">↗</span>
        </a>
      </div>
      <div className="forecast-plot relative mt-1 desktop:max-h-[248px]" ref={container} onPointerLeave={() => setHover(undefined)}>
        <svg width="100%" height="100%" role="img" aria-label={`Hourly observations, predictions and previous-hour values in ${unit}. Target ${time(target.ms)} CEST.`}>
          <rect x={x(8) - gap / 2} width={gap} height={height - 4} rx={6} fill="var(--color-prediction)" opacity=".10" />
          <line x1={x(8) - gap / 2} x2={x(8) - gap / 2} y2={height - 4} stroke="var(--color-action)" />
          <text x={x(8)} y={19} textAnchor="middle" className="fill-highlight text-xs font-bold">{gap >= 105 ? 'Forecast target' : gap > 45 ? 'Target' : 'F'}</text>
          {[0, 1, 2, 3, 4].map(i => (
            <g key={i}>
              <line x1={left} x2={width - 8} y1={tickY(i)} y2={tickY(i)} stroke="currentColor" opacity=".12" />
              <text x={left - 8} y={tickY(i) + 4} textAnchor="end" className="fill-support text-xs">
                {Number((step * i).toPrecision(4))}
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
                <path d={path} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.key === 'previous' ? '4 4' : undefined} />
                {points.map((point, i) => {
                  const value = point[s.key]
                  return value === undefined ? null : (
                    <circle key={i} cx={x(i)} cy={y(value)} r={i === hover ? 5 : 3.5} stroke="var(--color-panel)" />
                  )
                })}
              </g>
            )
          })}
          {points.map((point, i) => (
            <g key={i}>
              {i % (gap < 25 ? 4 : gap < 40 ? 2 : 1) === 0 && (
                <text x={i === 8 && gap < 40 ? width - 2 : x(i)} y={height - 11} textAnchor={i === 8 && gap < 40 ? 'end' : 'middle'}
                  className={i === 8 ? 'fill-highlight text-xs font-bold' : 'fill-support text-xs'}>{time(point.ms)}</text>
              )}
            </g>
          ))}
        </svg>
        <div role="group" aria-label="Hourly values. Use left and right arrows to inspect hours.">
          {points.map((point, i) => (
            <button key={i} type="button" tabIndex={cursor === i ? 0 : -1}
              className="absolute top-0 h-full rounded-control focus-visible:-outline-offset-2 last:cursor-pointer"
              style={{ left: x(i) - gap / 2, width: gap }}
              aria-label={time(point.ms) + (i === points.length - 1 ? ' forecast details' : ' hourly values')}
              aria-describedby={hover === i ? 'traffic-tip' : undefined}
              aria-haspopup={i === points.length - 1 ? 'dialog' : undefined}
              onPointerEnter={() => setHover(i)}
              onFocus={() => { setCursor(i); setHover(i) }}
              onBlur={() => setHover(undefined)}
              onClick={() => i === points.length - 1 ? onDetails() : setHover(i)}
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
          <ChartTooltip id="traffic-tip" onDismiss={() => setHover(undefined)} className="top-7"
            style={hover! > 4 ? { left: '5%' } : { right: '5%' }}>
            <strong>{date(selected.ms)} · {time(selected.ms)} CEST</strong>
            {series.map(s => {
              const value = selected[s.key]
              return <div key={s.key} className="mt-1 flex justify-between gap-3 text-support">
                {s.key === 'predicted' ? selected.fallback ? 'XGBoost' : 'Fusion' : s.label}
                <span className="text-main">{value === undefined ? '—' : amount(value, unit) + ' ' + unit}</span>
              </div>
            })}
          </ChartTooltip>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-caption text-support">
        <p>History ends at {time(target.ms)} CEST. Actual hidden until {time(target.ms + HOUR)}. Press F for forecast details.</p>
        <button className="min-h-touch cursor-pointer font-bold text-highlight hover:underline" aria-haspopup="dialog" aria-keyshortcuts="F" onClick={onDetails}>
          {time(target.ms + HOUR)} · View results →
        </button>
      </div>
    </section>
  )
}
