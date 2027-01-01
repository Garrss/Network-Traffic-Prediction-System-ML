import { useEffect, useState } from 'react'
import { Icon } from './Icon'

const tones: Record<string, string> = {
  running: 'text-success', completed: 'text-success', ready: 'text-success',
  paused: 'text-warning', waiting: 'text-warning', pending: 'text-warning',
  processing: 'text-info', scheduled: 'text-info', updating: 'text-info',
  failed: 'text-danger', offline: 'text-danger', cancelled: 'text-support',
}

export function StatusBadge({ status }: { status: string }) {
  const key = status.trim().toLowerCase()
  return <span className={'status-badge ' + (tones[key] ?? 'text-support')}>
    {key ? key[0]!.toUpperCase() + key.slice(1).replaceAll('_', ' ') : 'Unknown'}
  </span>
}

export function Countdown({ deadline, prefix = 'Next run in ' }: { deadline: string; prefix?: string }) {
  const end = Date.parse(deadline)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number | undefined
    function tick() {
      const current = Date.now()
      setNow(current)
      if (current < end) timer = window.setTimeout(tick, Math.min(1000, end - current))
    }
    tick()
    return () => window.clearTimeout(timer)
  }, [end])
  const left = Math.ceil((end - now) / 1000)
  if (!Number.isFinite(left)) return null
  const parts = [Math.floor(left / 60) % 60, left % 60]
  if (left >= 3600) parts.unshift(Math.floor(left / 3600))
  return <span role="timer" aria-live="off" className="text-control tabular-nums text-highlight">
    {left > 0 ? prefix + parts.map(n => String(n).padStart(2, '0')).join(':') : 'Awaiting update'}
  </span>
}

export function HourProgress({ value, total, label }: { value: number; total: number; label: string }) {
  const valid = Number.isFinite(total) && total > 0 && Number.isFinite(value)
  const hours = valid ? Math.max(0, Math.min(value, total)) : undefined
  return <div className="grid min-w-0 gap-2">
    <div className="flex flex-wrap justify-between gap-x-3 text-caption text-support tabular-nums">
      <span>{label}</span>
      {hours !== undefined && <strong className="text-main"><span>{hours} / {total} h</span> · {Math.round(100 * hours / total)}%</strong>}
    </div>
    <progress className="activity-progress" aria-label={label} max={valid ? total : 1} value={hours} />
  </div>
}

// Render inside the active dialog so the live region stays outside inert content.
export function Toast({ message, onDismiss, failed, duration = 8000 }: { message: string; failed?: boolean; duration?: number; onDismiss: () => void }) {
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!message || hovered || focused) return
    const timer = window.setTimeout(onDismiss, duration)
    return () => window.clearTimeout(timer)
  }, [message, hovered, focused, onDismiss, duration])
  return <div className={message ? 'feedback-card sticky top-0 z-10 items-center shadow-lg '+(failed?'border-danger/60':'border-success/40') : 'sr-only'}
    onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
    <span role="status" aria-atomic="true" className={'min-w-0 flex-1 text-control '+(failed?'text-danger':'text-success')}>{message}</span>
    {message && <button type="button" className="grid size-touch shrink-0 cursor-pointer place-items-center rounded-control hover:bg-panel"
      aria-label="Dismiss notification" onClick={() => {setHovered(false); setFocused(false); onDismiss()}}>
      <Icon name="close" />
    </button>}
  </div>
}
