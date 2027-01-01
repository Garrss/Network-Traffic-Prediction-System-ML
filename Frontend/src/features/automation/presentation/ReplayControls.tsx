import {sessionModel,sessionSource} from '../application/context'
import { stamp } from '../../forecast/presentation/ReplayResults'
import { useState, type ReactNode } from 'react'
import { StatusBadge } from '@/app/Feedback'
import type { ReplaySource } from '../domain/session'
import { useSession } from './SessionProvider'

export function SessionLink() {
  const { session } = useSession()
  if (!session) return null
  return <div className="panel flex min-h-touch flex-wrap items-center gap-3 border border-divider text-caption">
    <StatusBadge status={session.status} />
    <span>{sessionSource(session)} · {sessionModel(session)} · {stamp(session.target)} UTC · Institution {session.institution} · {session.history.length}/{session.total} h</span>
    <div className="ml-auto flex flex-wrap gap-4 text-highlight font-bold">
      {session.source.csv && <a href="#prediction-playground?replay">Open CSV replay</a>}
      <a href="#traffic-forecast">View replay →</a>
    </div>
  </div>
}

export function ReplayControls({ source, institution, target, schedule }: {
  source: ReplaySource; institution: string; target: number; schedule?: ReactNode
}) {
  const { dispatch } = useSession()
  const [xgbOnly,setXgbOnly] = useState(false)
  const [seconds, setSeconds] = useState(5)
  return <section aria-label="Automatic replay" className="panel grid grid-cols-1 gap-3 border border-highlight/30">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-subtitle">Automatic replay</h2>
          <span className="text-label uppercase tracking-wide text-highlight">Historical demo</span>
        </div>
        <p className="text-caption text-support">
          Quick demo · Up to 24 hours in this tab · No live traffic
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
          <select className="form-control" aria-label="Replay model" value={xgbOnly?'xgb':'fusion'}
            onChange={e=>setXgbOnly(e.target.value==='xgb')}>
            <option value="fusion">Fusion · 5%</option><option value="xgb">XGBoost · 1%</option>
          </select>
          <select className="form-control" aria-label="Replay interval" value={seconds}
            onChange={e => setSeconds(Number(e.target.value))}>
            <option value="5">5 seconds</option><option value="60">1 minute</option><option value="3600">1 hour</option>
          </select>
          <button className="button-secondary" onClick={() => {
            dispatch({ type:'start', source:{...source,xgbOnly}, institution, target,
              intervalMs: seconds * 1000, now: Date.now() })
          }}>Start demo</button>
          {schedule}
      </div>
    </div>
  </section>
}
