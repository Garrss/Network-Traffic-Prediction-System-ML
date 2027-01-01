import { useSession } from '@/features/automation/presentation/SessionProvider'
import { SessionLink } from '@/features/automation/presentation/ReplayControls'
import { Dialog } from '@/app/Dialog'
import { Icon } from '@/app/Icon'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { pages, type DashboardPage } from './navigation'

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden="true" className="grid size-9 place-items-center rounded-nav bg-action text-metric font-bold text-inverse">C</span>
      <div>
        <div className="text-base leading-5 font-bold">CESNET</div>
        <div className="text-brand tracking-brand text-support">TRAFFIC LAB</div>
      </div>
    </div>
  )
}

export function Navigation({ page, compact = false }: { page: DashboardPage; compact?: boolean }) {
  return (
    <nav aria-label="Dashboard" className={compact ? 'grid grid-cols-4 gap-2' : 'grid gap-2'}>
      {pages.map(item => (
        <a key={item.id} href={'#' + item.id}
          aria-current={page.id === item.id ? 'page' : undefined}
          className={`nav-item gap-2 ${compact ? 'justify-center px-1 text-center' : 'min-h-11 px-3 sidebar:gap-1.5 sidebar:px-1 sidebar:text-caption desktop:gap-2 desktop:px-2 desktop:text-sm'}`}>
          <Icon name={item.id} />
          {item.title}
        </a>
      ))}
    </nav>
  )
}

function MobileMenu({ page }: { page: DashboardPage }) {
  const [expanded, setExpanded] = useState(false)
  const menu = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const tablet = window.matchMedia('(min-width: 48rem)')
    const close = () => menu.current?.close()
    tablet.addEventListener('change', close)
    window.addEventListener('hashchange', close)
    return () => {
      tablet.removeEventListener('change', close)
      window.removeEventListener('hashchange', close)
    }
  }, [])

  return (
    <div className="md:hidden">
      <button type="button" aria-haspopup="dialog" aria-controls="mobile-menu" aria-expanded={expanded}
        aria-label="Menu" className="grid size-11 cursor-pointer place-items-center rounded-control bg-panel hover:bg-input" onClick={() => { menu.current?.showModal(); setExpanded(true) }}>
        <Icon name="menu" />
      </button>
      <Dialog id="mobile-menu" onClose={() => setExpanded(false)} ref={menu} aria-label="Dashboard menu"
        className="m-auto w-[min(22rem,calc(100%-2rem))] rounded-panel bg-sidebar p-4"
        onClick={event => {
          const target = event.target
          if (target instanceof Element && target.closest('a')) menu.current?.close()
        }}>
        <div className="mb-6 flex items-center justify-between">
          <Brand />
          <button type="button" onClick={() => menu.current?.close()} aria-label="Close" className="grid size-11 cursor-pointer place-items-center rounded-control bg-panel"><Icon name="close" /></button>
        </div>
        <Navigation page={page} />
      </Dialog>
    </div>
  )
}

interface LayoutProps {
  page: DashboardPage
  beforeTitle?: ReactNode
  headerAction?: ReactNode
  children: ReactNode
}

export function DashboardLayout({ page, children, beforeTitle, headerAction }: LayoutProps) {
  const { session } = useSession()
  const title = useRef<HTMLHeadingElement>(null)
  const previous = useRef(page)
  useEffect(() => {
    document.title = page.title + ' | CESNET Traffic Lab'
    if (previous.current !== page) {
      previous.current = page
      window.scrollTo(0, 0)
      title.current?.focus({ preventScroll: true })
    }
  }, [page])

  const replay = session && page.id === "traffic-forecast"

  return (
    <div className={replay ? undefined : "dashboard mx-auto flex min-h-dvh max-w-[110rem] flex-col sidebar:grid sidebar:grid-cols-[var(--spacing-sidebar)_minmax(0,1fr)]"}>
      <a href="#main-content" className="skip-link" onClick={event => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      <aside hidden={!!replay} className="bg-sidebar border-b border-divider sidebar:border-b-0 sidebar:border-r px-4 py-3 md:flex md:items-center md:gap-4 sidebar:sticky sidebar:top-0 sidebar:h-dvh sidebar:flex-col sidebar:items-stretch sidebar:gap-0 sidebar:overflow-y-auto sidebar:px-2.5 sidebar:py-[clamp(1rem,2.3dvh,1.5rem)] desktop:px-3.5">
        <div className="flex items-center justify-between sidebar:mx-2 sidebar:mb-[clamp(1.25rem,3dvh,2rem)] desktop:mb-8">
          <Brand />
          <MobileMenu page={page} />
        </div>
        <div className="hidden flex-1 md:block sidebar:hidden"><Navigation page={page} compact /></div>
        <div className="hidden sidebar:block"><Navigation page={page} /></div>
        <div className="mt-auto hidden px-2 pt-8 text-caption sidebar:block">
          <div className="border-t border-divider pt-3 font-bold">CESNET-TimeSeries24</div>
          <p className="mt-1 text-support">Hourly institution aggregates</p>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1} className={replay ? undefined : "dashboard-content group/dashboard flex min-w-0 flex-1 flex-col" + (page.id === "model-evaluation" ? " desktop:px-8 desktop:pt-6 desktop:[--header-gap:4px] desktop:gap-[21px]" : "")}>
        <header hidden={!!replay}>
          {beforeTitle || <div className="mb-[var(--header-gap)] flex flex-wrap max-md:hidden items-center justify-between gap-2 text-caption text-support">
            <span>Traffic Lab &nbsp;/&nbsp; {page.id === 'traffic-forecast' ? 'Historical replay' : page.id === 'model-evaluation' ? 'Test results' : page.title}</span>
            {page.id === 'prediction-playground' && <span className="text-control text-highlight">
              <span className="group-has-[[data-source=csv]]/dashboard:hidden">Historical replay</span>
              <span className="hidden group-has-[[data-source=csv]]/dashboard:inline">Local CSV</span>
            </span>}
          </div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 ref={title} tabIndex={-1} className="text-display tracking-tight text-balance">{page.title}</h1>

            {headerAction}
          </div>
          <p className={page.id === 'prediction-playground' || page.id === 'traffic-forecast' || page.id === 'model-evaluation' || beforeTitle ? 'sr-only' : 'mt-1 text-support max-md:sr-only desktop:mt-2'}>{page.description}</p>
        </header>
        {page.id !== 'traffic-forecast' && <SessionLink />}
        {children}
      </main>
    </div>
  )
}
