import { Toast } from '@/app/Feedback'
import { stamp, mb } from '../../forecast/presentation/ReplayResults'
import { createContext, useState, useCallback, useRef, useContext, useEffect, useReducer, type Dispatch, type ReactNode } from 'react'
import type { Action, ReplayReader, Session } from '../domain/session'
import { transition } from '../application/session'
import { historical } from '../infrastructure/historical'
import { HOUR } from '../../forecast/application/replay'
import { useServerSession } from './useServerSession'
import type { ServerRef } from '../application/schedule'

const Context = createContext<{ session: Session | null; dispatch: Dispatch<Action>
  server: ReturnType<typeof useServerSession>; follow: (ref:ServerRef)=>void } | null>(null)

export function useSession() {
  const value = useContext(Context)
  if (!value) throw Error('SessionProvider is missing')
  return value
}

export function SessionProvider({ children, reader = historical }: { children: ReactNode; reader?: ReplayReader }) {
  const [session, local] = useReducer(transition, null)
  const server = useServerSession()
  const {select}=server
  const follow=useCallback((ref:ServerRef)=>{
    local({type:'cancel'})
    local({type:'clear'})
    select(ref)
  },[select])
  const dispatch=useCallback((action:Action)=>{
    if(action.type==='start') select(null)
    local(action)
  },[select])
  const previous = useRef<Session | null>(null)
  const [message,setMessage] = useState('')
  const dismiss = useCallback(()=>setMessage(''),[])
  useEffect(()=>{
    const prior=previous.current
    previous.current=session
    if (!session || session.status==='cancelled' || session.status==='processing') return dismiss()
    const latest=session.history.at(-1)
    if (session.status==='failed') {
      setMessage('Forecast failed · '+stamp(session.target+HOUR)+' UTC · Retry in Traffic Forecast')
    } else if (session.status==='completed') {
      setMessage('Schedule complete · '+session.history.length+' forecasts · Institution '+session.institution)
    } else if (latest && latest!==prior?.history.at(-1)) {
      setMessage('New forecast ready · '+stamp(session.target)+' UTC · '+mb(latest.predictedBytes)+' MB')
    }
  },[session,dismiss])

  useEffect(() => {
    if (session?.status === 'running') {
      const timer = window.setTimeout(() => dispatch({ type: 'due', session }), Math.max(0, session.deadline - Date.now()))
      return () => window.clearTimeout(timer)
    }
    if (session?.status !== 'processing') return
    const controller = new AbortController()
    const { signal } = controller
    // Give the simulated read a visible processing phase, without delaying live API reads.
    const demo = !session.source.csv && session.source.saved && !session.singleStep && !session.retrying
    const read = () => reader.read(session.source, session.institution, session.target + HOUR, session.retrying, signal).then(
      row => { if (!signal.aborted) dispatch({ type: 'result', session, row, now: Date.now() }) },
      error => {
        if (!signal.aborted) dispatch({ type: 'failure', session,
          error: error instanceof Error ? error.message : 'Could not read the forecast.' })
      },
    )
    const timer = demo ? window.setTimeout(read,350) : undefined
    if (!demo) void read()
    return () => {window.clearTimeout(timer);controller.abort()}
  }, [session, reader])
  return <Context.Provider value={{session, dispatch, server, follow}}>{children}
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[min(28rem,calc(100vw-2rem))] pointer-events-none [&_button]:pointer-events-auto [body:has([data-schedule-activity])_&]:hidden [body:has([data-explanation])_&]:hidden [body:has([data-reservation])_&]:hidden [body:has([data-recovery])_&]:hidden [body:has([data-session-metrics])_&]:hidden">
      <Toast duration={2500} message={message} failed={session?.status==='failed'} onDismiss={dismiss}/>
    </div>
  </Context.Provider>
}
