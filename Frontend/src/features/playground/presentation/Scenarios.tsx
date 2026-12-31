import { Dialog } from '@/app/Dialog'
import { useRef } from 'react'
import { Icon } from '@/app/Icon'

const scenarios = [
  ['ready', 'Historical ready', 'Institution 128 · 24 consecutive hours'],
  ['gap', 'Historical fallback', 'Institution 8 · XGBoost with a gap'],
  ['empty', 'No historical target', 'Choose another hour to recover'],
  ['failure', 'Inference failed', 'Simulated failure · Retry with the prediction service'],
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
