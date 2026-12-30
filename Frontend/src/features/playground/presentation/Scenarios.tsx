import { Dialog } from '@/app/Dialog'
import { useRef } from 'react'
import { Icon } from '@/app/Icon'
import { date, time } from '@/features/forecast/application/replay'
import { HOUR, validate, type Input } from '../application/input'

const scenarios = [
  ['ready', 'Historical ready', 'Institution 128 · 24 consecutive hours'],
  ['gap', 'Historical fallback', 'Institution 8 · XGBoost with a gap'],
  ['empty', 'No historical target', 'Choose another hour to recover'],
  ['failure', 'Inference failed', 'Simulated failure · Retry with the local model'],
  ['csv', 'CSV · Fusion ready', '128_complete.csv'],
  ['fallback', 'CSV · XGBoost fallback', '8_gap.csv'],
  ['invalid', 'CSV · Validation error', 'Missing last value'],
  ['weekly', 'CSV · Missing weekly lag', 'Missing observation 168 hours earlier'],
] as const
export type Scenario = typeof scenarios[number][0]

export function ScenarioMenu({ onSelect }: { onSelect: (scenario: Scenario) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return <>
    <button className="button-secondary"
      aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>All scenarios</button>
    <Dialog ref={dialog} aria-labelledby="scenario-title" className="panel m-auto w-[min(40rem,94%)]">
      <div className="flex items-center justify-between gap-2">
        <h2 id="scenario-title" className="text-subtitle">All scenarios</h2>
        <form method="dialog"><button aria-label="Close" className="grid size-11 cursor-pointer place-items-center rounded-control hover:bg-input"><Icon name="close" /></button></form>
      </div>
      <p className="mb-4 text-support">Choose a sample to replace the current selection and result. Files stay in this browser.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {scenarios.map(([key, title, description]) =>
          <button key={key} className="cursor-pointer rounded-card border border-main/15 bg-input p-3 text-left hover:border-highlight hover:bg-selected"
            onClick={() => { dialog.current?.close(); onSelect(key) }}>
            <strong className="block text-highlight">{title}</strong>
            <span className="text-caption text-support">{description}</span>
          </button>)}
      </div>
    </Dialog>
  </>
}

export function SelectionSummary({ input, count }: { input: Input; count: number }) {
  const { target } = input
  const utc = (ms: number) => new Date(ms).toISOString().slice(11, 16)
  return <section className="panel flex flex-col justify-between gap-5 border border-main/10 md:p-5">
    <div>
      <p className="text-support">Historical selection</p>
      <h2 className="my-2 text-metric">Institution {input.id}</h2>
      <p className="text-support">CESNET-TimeSeries24</p>
    </div>
    <div className="space-y-1 border-y border-main/10 py-5 tabular-nums">
      <p className="text-support">{new Date(target).toLocaleDateString('en-GB', { timeZone: 'UTC', dateStyle: 'medium' })}</p>
      <p className="text-control">{utc(target)}–{utc(target + HOUR)} UTC</p>
      <p className="text-control text-highlight">{time(target)}–{time(target + HOUR)} CEST</p>
      <p className="text-caption text-support">{date(target)} · Europe/Prague · UTC+2</p>
    </div>
    <div>
      <strong>Validated input</strong>
      <p className="mt-1 text-support">{count}/24 hourly inputs · Weekly lag {Number.isFinite(validate(input, 'historical').weekly) ? 'available' : 'missing (trained default)'}.</p>
    </div>
  </section>
}
