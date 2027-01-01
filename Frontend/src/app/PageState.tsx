import { Icon } from './Icon'
import { Component, type ReactNode } from 'react'

export function LoadingPanel({ label }: { label: string }) {
  return <div role="status" className="panel flex min-h-36 items-center justify-center gap-3 text-support">
    <span aria-hidden="true" className="size-5 rounded-full border-2 border-highlight border-r-transparent motion-safe:animate-spin" />
    {label}
  </div>
}

export function RecoveryPanel({ title, children, retry, retryLabel = 'Retry', alternative }: {
  title: string
  children?: ReactNode
  retry: () => void
  retryLabel?: string
  alternative?: ReactNode
}) {
  return <section className="feedback-card flex-wrap items-center justify-between">
    <div role="alert" className="flex min-w-0 items-start gap-2">
      <span className="mt-1 text-danger"><Icon name="info" /></span>
      <div>
        <h2 className="text-control">{title}</h2>
        {children && <p className="mt-1 text-support">{children}</p>}
      </div>
    </div>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="button-primary" onClick={retry}>{retryLabel}</button>
      {alternative}
    </div>
  </section>
}

export function PageNotice({ title, children }: { title: string; children: ReactNode }) {
  return <RecoveryPanel title={title} retryLabel="Reload page" retry={() => window.location.reload()}>
    {children}
  </RecoveryPanel>
}

export class PageBoundary extends Component<{ title: string; children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed
      ? <PageNotice title={this.props.title + ' unavailable'}>The page could not load. Reload to try again or use the dashboard menu to open another page.</PageNotice>
      : this.props.children
  }
}
