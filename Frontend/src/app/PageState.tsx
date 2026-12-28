import { Component, type ReactNode } from 'react'

export function LoadingPanel({ label }: { label: string }) {
  return <div role="status" className="panel flex min-h-36 items-center justify-center gap-3 text-support">
    <span aria-hidden="true" className="size-5 rounded-full border-2 border-highlight border-r-transparent motion-safe:animate-spin" />
    {label}
  </div>
}

export function PageNotice({ title, children }: { title: string; children: ReactNode }) {
  return <section role="alert" className="panel border border-highlight/30">
    <h2 className="text-subtitle text-highlight">{title}</h2>
    <p className="my-3 text-support">{children}</p>
    <button className="button-primary" onClick={() => window.location.reload()}>Reload page</button>
  </section>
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
