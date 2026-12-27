import type { ReactNode } from 'react'
import type { Report } from '../domain/scenario'
import { matchedWaste } from '../application/simulation'
import { gb, name } from './format'

export function MatchedWaste({ report, scope }: { report: Report; scope: ReactNode }) {
  const { panels, scale } = matchedWaste(report)
  return (
    <>
      <section className="panel border border-main/10">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-subtitle">Waste at matched congestion</h2>
          <span className="rounded-control bg-selected px-3 py-1 text-control text-highlight">Post-hoc interpolation</span>
          <div className="sm:ml-auto">{scope}</div>
        </div>
        <p className="text-support">These estimates interpolate the test curves at equal congestion rates. They do not select a reservation policy.</p>
        <p className="mt-1 text-caption text-highlight">Use the 1% and 5% tabs to see actual outcomes from settings chosen on validation data.</p>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        {panels.map(panel => (
          <section key={panel.limit} className="panel border border-main/10 md:p-5">
            <h2 className="text-subtitle">{panel.limit * 100}% congestion</h2>
            <div className="mt-2 flex flex-wrap justify-between text-caption text-support">
              <span>Estimated unused reservation (GB)</span><span>Lower is better</span>
            </div>
            <ol className="mt-5 grid gap-5 pb-3">
              {panel.rows.map(row => (
                <li key={row.policy} className={row.policy === 'fusion' ? 'text-highlight' : ''}>
                  <div className="mb-2 flex justify-between gap-1">
                    <strong>{name(row.policy, true)}</strong><span className="font-mono">{gb(row.waste)}</span>
                  </div>
                  <div className="h-2 rounded bg-main/10">
                    <div className={`h-full rounded ${row.policy === 'fusion' ? 'bg-action' : 'bg-support'}`} style={{ width: row.waste / scale * 100 + '%' }} />
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <section className="panel border border-main/10">
        <h2 className="text-subtitle">{name(panels[0]!.best.policy)} has the lowest estimated waste at both rates.</h2>
        <p className="mt-2 text-support">Fusion has {panels.map(p => gb(p.difference) + ' GB more at ' + p.limit * 100 + '%').join(' and ')}. Both charts use the same scale.</p>
      </section>
    </>
  )
}
