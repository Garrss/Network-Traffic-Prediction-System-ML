import { Icon } from '@/app/Icon'
import { useRef } from 'react'

const definitions = [
  ['MAE', 'Mean absolute error in GB per target.'],
  ['RMSE', 'Root mean squared error penalizes large misses more.'],
  ['WAPE', 'Total absolute error divided by total actual traffic.'],
  ['Bias', 'Net forecast error as a share of actual traffic.'],
  ['Busy-hour bias', 'Bias calculated only across busy hours.'],
  ['Busy shortfall', 'Total GB above the forecast during busy hours.'],
]

export function MetricDefinitions() {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button className="flex min-h-touch cursor-pointer items-center gap-2 rounded-control border border-highlight/25 bg-selected px-4 text-control text-highlight hover:border-highlight"
        aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <Icon name="info" />
        Metric definitions
      </button>
      <dialog ref={dialog} aria-labelledby="definitions-title"
        className="m-auto w-[min(35rem,92%)] rounded-panel border border-highlight/30 bg-panel px-5 pb-4 text-main backdrop:bg-black/70">
        <div className="flex flex-wrap items-center justify-between gap-x-3 pt-2">
          <h2 className="text-subtitle" id="definitions-title">How to read the scores</h2>
          <form method="dialog" className="text-highlight">
            <span className="mr-2">Shared Test ·</span>
            <button className="min-h-touch cursor-pointer hover:underline"><span aria-hidden="true">[X] </span>Close</button>
          </form>
        </div>
        <dl>
          {definitions.map(([name, detail]) => (
            <div key={name} className="grid gap-1 border-t border-main/15 py-2 sm:grid-cols-[120px_1fr]">
              <dt className="font-bold text-highlight">{name}</dt><dd>{detail}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-support">Negative bias means the model underpredicts traffic overall.</p>
      </dialog>
    </>
  )
}
