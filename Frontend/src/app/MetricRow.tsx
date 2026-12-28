import type { ReactNode } from 'react'

interface Props {
  title: ReactNode
  status?: ReactNode
  fields: [string, ReactNode][]
  primary?: boolean
}

export function MetricRow({ title, status, fields, primary }: Props) {
  return (
    <div className={`rounded-card border px-3 py-2 text-caption tabular-nums ${primary
      ? 'border-highlight/30 bg-selected' : 'border-main/10 bg-input/50'}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 font-bold">
        <div className={primary ? 'text-highlight' : ''}>{title}</div>
        {status && <span>{status}</span>}
      </div>
      <dl className={`mt-1 grid gap-2 ${fields.length % 3 === 0 ? 'grid-cols-2 min-[360px]:grid-cols-3' : 'grid-cols-2'}`}>
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-support">{label}</dt>
            <dd className="font-bold wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
