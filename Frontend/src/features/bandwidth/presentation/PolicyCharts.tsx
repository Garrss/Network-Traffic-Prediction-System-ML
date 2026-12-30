import { ChartTooltip } from '@/app/ChartTooltip'
import { Icon } from '@/app/Icon'
import { useState } from 'react'
import type { Policy, Scenario } from '../domain/scenario'
import { gb, name, rate } from './format'

// Label anchors are separate from the measured coordinates of clustered policies.
const anchors: Record<string, [number, number, number, number]> = {
  persistence: [30, 8, 39, 8], static: [30, 22, 70, 26],
  lstm: [30, 36, 39, 33], xgboost: [30, 60, 18, 84],
  hybrid: [58, 55, 53, 93], fusion_floor: [79, 69, 55, 72],
  fusion: [66, 91, 54, 53],
}

type ChartProps = { scenario: Scenario; onSelect: (p: Policy) => void }

export function Scatter({ scenario, onSelect, onCompare }: ChartProps & { onCompare: () => void }) {
  const [active, setActive] = useState<Policy>()
  const tight = scenario.limit === 0.01
  const minX = tight ? 0.006 : 0
  const maxX = tight ? 0.0105 : 0.06
  const minY = tight ? 1.4e6 : 0.8e6
  const x = (v: number) => (v - minX) / (maxX - minX) * 100
  const y = (v: number) => (1.8e6 - v) / (1.8e6 - minY) * 100
  const ticks = tight ? [0.006, 0.007, 0.008, 0.009, 0.010] : [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06]
  return (
    <section className="panel min-w-0 border border-main/10 py-2">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="text-subtitle">Congestion vs. waste</h2>
        <button type="button" aria-haspopup="dialog" aria-keyshortcuts="P" onClick={onCompare}
          className="inline-flex min-h-touch cursor-pointer items-center gap-2 rounded-control border border-line-control bg-input px-3 text-control hover:border-highlight hover:text-highlight">
          <Icon name="table" />
          <span className="md:hidden">Table [P]</span><span className="hidden md:inline">Compare [P]</span>
        </button>
      </div>
      <div className="mt-2 text-caption text-support desktop:mt-0">Waste (GB)</div>
      <div className="relative mt-4 mr-4 mb-6 ml-11 h-56 text-xs sm:h-40 desktop:h-36">
        {[0, 1, 2, 3, 4].map(i => (
          <div key={i} className="absolute w-full border-t border-main/10" style={{ top: i * 25 + '%' }}>
            <span className="absolute right-full -translate-y-1/2 pr-1 text-support">{(1.8 - (tight ? .1 : .25) * i).toFixed(2)}M</span>
          </div>
        ))}
        {ticks.map(t => <span key={t} className="absolute top-full mt-1 -translate-x-1/2 text-support"
          style={{ left: x(t) + '%' }}>{(t * 100).toFixed(tight ? 1 : 0)}%</span>)}
        <div className="absolute h-full border-l border-dashed border-highlight" style={{ left: x(scenario.limit) + '%' }}>
          <span className="absolute bottom-full -translate-x-1/2 whitespace-nowrap text-highlight">Limit {scenario.limit * 100}%</span>
        </div>
        {scenario.rows.map(row => {
          const a = anchors[row.policy]!
          const lx = tight ? a[2] : a[0]
          const ly = tight ? a[3] : a[1]
          const px = x(row.rate)
          const py = y(row.waste)
          const fusion = row.policy === 'fusion'
          return (
            <div key={row.policy} onPointerEnter={() => setActive(row)} onPointerLeave={() => setActive(undefined)}>
              <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
                <line x1={px + '%'} y1={py + '%'} x2={lx + '%'} y2={ly + '%'} stroke="currentColor" opacity={active === row ? 1 : .38} />
              </svg>
              <button className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer whitespace-nowrap rounded bg-panel px-0.5 py-0.5 font-bold hover:z-10 hover:text-highlight focus-visible:z-10 ${fusion ? 'text-highlight' : ''}`}
                style={{ left: lx + '%', top: ly + '%' }} aria-label={'View ' + name(row.policy) + ' policy'}
                aria-describedby={active === row ? 'policy-tip' : undefined}
                onFocus={() => setActive(row)} onBlur={() => setActive(undefined)} onClick={() => onSelect(row)}>
                {name(row.policy)}
              </button>
              <button tabIndex={-1} aria-label={name(row.policy) + ' point'} onClick={() => onSelect(row)}
                style={{ left: px + '%', top: py + '%' }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer border border-main ${fusion ? 'size-3 rounded-full bg-action' : row.rate > scenario.limit || row.policy === 'static' || row.policy === 'persistence' ? 'size-2 rotate-45 bg-panel' : 'size-2 bg-main'} ${active === row ? 'z-10 ring-2 ring-highlight' : ''}`} />
            </div>
          )
        })}
        {active && (
          <ChartTooltip id="policy-tip" onDismiss={() => setActive(undefined)} className={`p-2 ${x(active.rate) > 50 ? 'left-0' : 'right-0'} ${y(active.waste) > 50 ? 'top-0' : 'bottom-0'}`}>
            <strong>{name(active.policy)}</strong><br />{rate(active.rate)} · {gb(active.waste)} GB
          </ChartTooltip>
        )}
      </div>
      <p className="text-center text-caption text-support">Overall congestion rate (%)</p>
    </section>
  )
}

export function Shortfall({ scenario, onSelect }: ChartProps) {
  const scale = Math.max(...scenario.rows.map(row => row.shortfall))
  return (
    <section className="panel flex min-w-0 flex-col border border-main/10 py-2">
      <div className="flex justify-between"><h2 className="text-subtitle">Shortfall by policy</h2><span className="text-support">GB</span></div>
      <div className="my-1 flex items-center gap-2 text-caption text-support">
        <span className="h-1.5 w-5 rounded bg-support" />Overall
        <span className="ml-3 h-1.5 w-5 rounded bg-action" />Busy hours
      </div>
      <div className="grid flex-1">
        {scenario.rows.map(row => (
          <button key={row.policy} onClick={() => onSelect(row)} aria-label={'Shortfall details for ' + name(row.policy)}
            className={`grid min-h-11 cursor-pointer grid-cols-[5.5rem_1fr_7rem] items-center gap-2 text-left text-caption hover:text-highlight md:pointer-fine:min-h-7 ${row.policy === 'fusion' ? 'text-highlight' : 'text-support'}`}>
            {name(row.policy)}
            <span className="grid gap-0.5">
              <span className="h-1.5 rounded bg-support" style={{ width: row.shortfall / scale * 100 + '%' }} />
              <span className="h-1.5 rounded bg-action" style={{ width: row.busyShortfall / scale * 100 + '%' }} />
            </span>
            <span className="text-right font-mono">{gb(row.shortfall)} / {gb(row.busyShortfall)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
