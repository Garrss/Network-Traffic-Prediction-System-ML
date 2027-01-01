import { Dialog } from '@/app/Dialog'
import { Allocation } from './Allocation'
import { PageNotice } from '@/app/PageState'
import { Icon } from '@/app/Icon'
import { useEffect, useRef, useState } from 'react'
import type { Mode, Policy, Population, Report, Scenario } from '../domain/scenario'
import { selectScenario } from '../application/simulation'
import { gb, name, rate, setting, status } from './format'
import { Scatter, Shortfall } from './PolicyCharts'
import { PolicyInfo, PolicyTable } from './PolicyTable'
import { MatchedWaste } from './MatchedWaste'

interface Choice<T> {
  value: T
  onChange: (value: T) => void
}

function Options<T extends string | number>({ title, options, value, onChange }: Choice<T> & { title: string; options: [T, string][] }) {
  return (
    <div role="group" aria-label={title} className="flex flex-wrap items-center gap-x-4 gap-y-1 max-md:w-full">
      <span className="hidden font-bold md:block">{title}</span>
      {title === 'Congestion Limit' && <span className="hidden min-[380px]:max-md:block">Limit</span>}
      <div className="flex flex-wrap gap-1.5 max-md:flex-1">
        {options.map(([key, label]) => (
          <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}
            className="min-h-touch min-w-14 cursor-pointer rounded-control border border-line-control bg-input px-3 text-control hover:bg-main/15 aria-pressed:border-action aria-pressed:bg-selected aria-pressed:text-highlight max-md:grow md:min-w-[70px] md:px-6">
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PopulationSelector(props: Choice<Population>) {
  return <Options<Population> {...props} title="Evaluation population" options={[['shared', 'Shared Test'], ['operational', 'Operational Test']]} />
}

function Calibration({ scenario, winner }: { scenario: Scenario; winner: Policy }) {
  const { calibration, validation, limit } = scenario
  const feasible = calibration <= limit
  return (
    <section className="grid flex-1 grid-cols-2 gap-2 min-[370px]:max-md:grid-cols-6 min-[370px]:max-md:[&>div]:col-span-2 min-[370px]:max-md:[&>div:nth-child(-n+2)]:col-span-3 rounded-card border border-highlight/15 bg-selected/70 px-4 py-4 text-caption text-support md:grid-cols-[1.1fr_1.8fr_1fr_1fr_1.1fr] md:divide-x md:[&>div]:px-2 md:divide-main/15">
      <div>Calibration winner<p className="mt-1 text-subtitle text-highlight">{name(winner.policy)}</p></div>
      <div>Feasibility
        <p className="mt-1 text-control text-main">{feasible ? 'Met the 5% limit' : 'No candidate met 1%'}</p>
        <p className="text-xs max-md:sr-only">{feasible ? 'Least waste among feasible candidates' : 'Lowest congestion, then least waste'}</p>
      </div>
      {([['Calibration', calibration], ['Validation check', validation], ['Test · ' + name(winner.policy), winner.rate]] as const).map(([title, value]) =>
        <div key={title}>{title}<p className="text-subtitle text-main">{rate(value)}</p>
          <p className={value > limit ? 'text-highlight' : ''}>{status(value, limit)}</p>
        </div>)}
    </section>
  )
}

function Metrics({ scenario, fusion, winner, differencePP }: ReturnType<typeof selectScenario>) {
  const values = [
    ['Congestion rate', rate(fusion.rate), status(fusion.rate, scenario.limit) + ' · ' + (differencePP > 0 ? '+' : '') + differencePP.toFixed(3) + ' pp'],
    ['Reserved volume', gb(fusion.reserved) + ' GB', 'Total Fusion reservations'],
    ['Wasted reservation', gb(fusion.waste) + ' GB', 'Unused reserved volume'],
    ['Shortfall', gb(fusion.shortfall) + ' GB', 'Demand above reservation'],
  ]
  return (
    <section aria-live="polite">
      <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-1">
        <h2 className="border-l-4 border-action pl-2 text-subtitle">Fusion Policy Performance</h2>
        <strong className="text-highlight">{fusion === winner ? 'Fusion won calibration' : 'Comparison only / XGBoost won calibration'}</strong>
        <span className="text-caption text-support sm:ml-auto">{scenario.population === 'shared' ? 'Shared' : 'Operational'} Test · {scenario.limit * 100}% limit</span>
      </div>
      <p className="mb-2 text-caption text-support">
        Calibration uses validation data. On the {scenario.population} test, Fusion reached {rate(fusion.rate)}
        {' '}against a {scenario.limit * 100}% target ({Math.abs(differencePP).toFixed(3)} percentage points {differencePP > 0 ? 'above' : differencePP < 0 ? 'below' : 'from target'}).
      </p>
      <dl className="grid gap-3 min-[360px]:grid-cols-2 md:grid-cols-4">
        {values.map(([title, value, note], index) => (
          <div data-primary={index === 0} className={index === 0 ? "metric-card py-4 text-highlight" : "metric-card py-4 text-support"} key={title}>
            <dt className="text-control">{title}</dt>
            <dd className={`text-subtitle tabular-nums xl:text-metric ${index ? 'text-main' : ''}`}>{value}</dd>
            <dd className="text-caption">{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

type DialogContent = 'scope' | 'definitions' | 'values' | Policy

interface Props {
  interactive: boolean
  header: HTMLDivElement | null
  onPopulation: (population:Population)=>void
  report: Report
  population: Population
  mode: Mode
  onChange: (mode: Mode) => void
}

export function BandwidthPage(props: Props) {
  const { report, population, mode } = props
  if (props.interactive) return <Allocation {...props} />
  const available = mode === 'matched'
    ? [0.01, 0.05].every(limit => report.matched.some(row => row.limit === limit && row.policy === 'fusion'))
    : report.scenarios.some(item => item.population === population && item.limit === mode && item.rows.length)
  if (!available) return <PageNotice title="Simulation unavailable">This report has no results for the selected scenario.</PageNotice>
  return <Simulation {...props} />
}

function Simulation({ report, population, mode, onChange, onPopulation }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [content, setContent] = useState<DialogContent>('scope')
  const matched = mode === 'matched'
  const result = selectScenario(report, matched ? 'shared' : population, matched ? 0.05 : mode)
  const { scenario, fusion, winner } = result
  const open = (value: DialogContent) => {
    setContent(value)
    dialog.current?.showModal()
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (matched || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.key.toLowerCase() !== 'p') return
      if (document.querySelector('dialog[open]') || (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]'))) return
      open('values')
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [matched])

  const scope = <button className="button-secondary" onClick={() => open('scope')}><Icon name="info" />Simulation scope</button>
  return (
    <div className={`grid min-w-0 grid-cols-1 ${matched ? 'gap-[var(--panel-gap)]' : 'gap-4'}`}>
      <div className="panel flex flex-wrap items-center justify-between gap-2 py-2">
        <Options<Mode> title="Congestion Limit" value={mode} onChange={onChange} options={[[.01, '1%'], [.05, '5%'], ['matched', 'Matched Waste']]} />
        {!matched && <PopulationSelector value={population} onChange={onPopulation} />}
        <div className="text-support max-md:text-caption xl:text-right">
          {matched ? 'Exploratory analysis / Shared test / ' + gb(scenario.targets) + ' institution-hours' : <>
            <strong className="text-main">{gb(scenario.targets)} institution-hours / {gb(scenario.busyTargets)} busy-hour targets</strong>
            <p className="text-caption">{scenario.rows.length} policies · Same test targets for every policy</p>
          </>}
        </div>
      </div>
      {matched ? <MatchedWaste report={report} scope={scope} /> : (
        <>
          <div className="grid grid-cols-1 items-center gap-2 @min-[57rem]:grid-cols-[1fr_auto]">
            <Calibration scenario={scenario} winner={winner} />
            {scope}
          </div>
          <Metrics {...result} />
          <div className="grid grid-cols-1 gap-[var(--panel-gap)] @min-[57rem]:grid-cols-[1.37fr_1fr]">
            <Scatter key={population + mode} scenario={scenario} onSelect={open} onCompare={() => open('values')} />
            <Shortfall scenario={scenario} onSelect={open} />
          </div>
          <section className="panel min-w-0 border border-main/10 py-1.5">
            <div className="mb-1 flex flex-wrap items-center gap-x-5 gap-y-1">
              <h2 className="text-subtitle">Reservation policies</h2>
              <button className="button-secondary" onClick={() => open('definitions')}><Icon name="info" />Policy definitions</button>
              <span className="text-caption text-support xl:ml-auto">Fusion reservation = {setting(fusion)} / Limit applies to overall congestion only</span>
            </div>
            <PolicyTable scenario={scenario} onSelect={open} />
          </section>
        </>
      )}
      <footer className="text-caption text-support">Reservations are independent per institution-hour. Shared link capacity, packet loss and queueing delay are outside this simulation.</footer>
      <Dialog ref={dialog} aria-labelledby="simulation-details" className="panel m-auto w-[min(58rem,95%)]">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-subtitle" id="simulation-details">{content === 'scope' ? 'Simulation scope' : content === 'definitions' ? 'Policy definitions' : content === 'values' ? 'Policy values' : name(content.policy, true)}</h2>
          <form method="dialog"><button className="form-control cursor-pointer">Close</button></form>
        </div>
        <p className="mb-2 text-highlight">{matched ? 'Shared Test · Matched Waste' : (population === 'shared' ? 'Shared Test' : 'Operational Test') + ' · ' + mode * 100 + '% limit'} · {gb(scenario.targets)} institution-hours</p>
        {content === 'scope' ? (
          <div className="grid gap-3">
            <p>Each institution reserves a volume for the next hour. Congestion is the share of institution-hours where demand exceeds the reservation. The limit applies to the overall rate.</p>
            <p>Waste counts unused reserved GB. Shortfall counts unmet demand in GB. Busy hours use each institution’s training P95.</p>
            <p>Shared Test compares seven policies on common targets. Operational Test includes XGBoost fallback when 24 consecutive hours are unavailable.</p>
            <p>Settings were chosen on calibration data and checked on separate validation and test periods. Matched Waste interpolates shared test curves after evaluation.</p>
          </div>
        ) : content === 'definitions' ? <PolicyInfo rows={scenario.rows} /> : content === 'values' ?
          <PolicyTable scenario={scenario} /> : (
            <>
              <PolicyInfo rows={[content]} />
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[['Overall congestion', rate(content.rate)], ['Busy-hour congestion', rate(content.busyRate)],
                  ['Reserved', gb(content.reserved) + ' GB'], ['Waste', gb(content.waste) + ' GB'],
                  ['Shortfall', gb(content.shortfall) + ' GB'], ['Busy shortfall', gb(content.busyShortfall) + ' GB']
                ].map(([label, value]) => <div key={label}><dt className="text-support">{label}</dt><dd className="font-bold">{value}</dd></div>)}
              </dl>
            </>
          )}
      </Dialog>
    </div>
  )
}
