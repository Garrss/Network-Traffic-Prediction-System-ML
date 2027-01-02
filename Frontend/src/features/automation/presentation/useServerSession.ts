import { useCallback, useEffect, useRef, useState } from 'react'
import { recoveryDelay, acceptsSnapshot, type Detail, type ServerRef } from '../application/schedule'
import type { Phase } from './ScheduleStatus'

const base = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'
const key = 'cesnet.automatic.v1:' + base

function restore(): ServerRef | null {
  try {
    const ref = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (Number.isSafeInteger(ref?.id) && ref.id > 0 && typeof ref.sessionKey==='string' && ref.sessionKey)
      return {id:ref.id, sessionKey:ref.sessionKey}
  } catch { /* Storage may be disabled. */ }
  return null
}

export function useServerSession() {
  const [ref,setRef] = useState(restore)
  const [job,setJob] = useState<Detail>()
  const [phase,setPhase] = useState<Phase>('sync')
  const [confirming,setConfirming] = useState(false)
  const [notice,setNotice] = useState('')
  const clearNotice = useCallback(()=>setNotice(''),[])
  const pending = useRef<AbortController | null>(null)
  const writing = useRef(false)
  const channel = useRef<BroadcastChannel | null>(null)
  const [recovery,setRecovery]=useState<{attempt:number;delay:number}|null>(null)
  const uncertain=useRef(false)
  const [hint,setHint] = useState(-1)
  const stopped = job?.status==='completed' || job?.status==='cancelled'

  const interrupt = useCallback((next:Phase)=>{
    if(writing.current) uncertain.current=true
    setRecovery(null)
    pending.current?.abort()
    pending.current=null
    writing.current=false
    setConfirming(false)
    setNotice('')
    setPhase(next)
  },[])

  const select = useCallback((value:ServerRef|null)=>{
    const next = value && {id:value.id,sessionKey:value.sessionKey}
    interrupt('sync')
    uncertain.current=false
    setHint(-1)
    setJob(undefined)
    setRef(next)
    try {
      if(next) sessionStorage.setItem(key,JSON.stringify(next))
      else sessionStorage.removeItem(key)
    } catch { /* Keep the active schedule in memory. */ }
  },[interrupt])

  async function refresh(action?:string,poll=false,conflict=false,attempt=0) {
    function recover(retryAfter?:string|null) {
      interrupt(navigator.onLine?'unavailable':'offline')
      const delay=recoveryDelay(attempt,retryAfter)
      if(delay!==null && navigator.onLine) setRecovery({attempt:attempt+1,delay})
    }
    if(!ref || (action && (!job || phase!=='live' || stopped))) return
    if(!navigator.onLine) return interrupt('offline')
    if(pending.current) {
      if(poll || writing.current) return
      pending.current.abort()
    }
    setRecovery(null)
    const controller=new AbortController()
    pending.current=controller
    writing.current=!!action
    const timeout=window.setTimeout(()=>controller.abort(),15000)
    if(!poll) setPhase(action?'processing':'sync')
    try {
      const path='/automatic/'+ref.id+(action?'/control':'')
      const response=await fetch(base+path,{
        signal:controller.signal,method:action?'POST':'GET',cache:'no-store',
        headers:{'Content-Type':'application/json'},
        body:action?JSON.stringify({action,revision:job?.revision,sessionKey:ref.sessionKey}):undefined,
      })
      if(pending.current!==controller) return
      if(response.status===409 && action) {
        // Never replay a mutation against a newer revision.
        pending.current=null
        writing.current=false
        await refresh(undefined,false,true)
        return
      }
      if(response.status===409) return interrupt('conflict')
      if(!response.ok) {
        const problem=await response.json().catch(()=>null)
        if(pending.current!==controller) return
        if(response.status===404 && !action) {
          // A proxy or an older API route can return 404 even though the schedule still exists.
          if(problem?.code!=='schedule_not_found' && problem?.error!=='Unknown automatic schedule')
            return recover()
          select(null)
          setNotice('Schedule no longer available. Select a saved schedule.')
          return
        }
        if(problem?.recovery!=='check_configuration' &&
          ([408,429,500,502,503,504].includes(response.status) || action))
          return recover(response.headers.get('Retry-After'))
        interrupt('unavailable')
        setNotice(problem?.recovery==='check_configuration'
          ? 'Database not configured. Check the backend settings before retrying.'
          : 'The server rejected the request. Check the schedule before retrying.')
        return
      }
      const data:Detail=await response.json()
      if(pending.current!==controller) return
      if(!acceptsSnapshot(data,ref,job)) return interrupt('conflict')
      data.rows.sort((a,b)=>Date.parse(a.hourStart)-Date.parse(b.hourStart))
      const reconciled=uncertain.current
      uncertain.current=false
      if(reconciled)
        setNotice('Schedule checked after a lost response. Review its status before sending another action.')
      else if(conflict)
        setNotice('Schedule changed. Review the latest state before trying again.')
      else if(job && data.status==='completed' && job.status!=='completed')
        setNotice('Schedule complete · '+data.rows.length+' forecasts · '+data.skipped.length+' skipped')
      else if(job && data.rows.length>job.rows.length)
        setNotice('Forecast ready · '+data.rows.at(-1)!.hourStart.slice(0,16).replace('T',' ')+' UTC')
      else if(job && !poll) setNotice('Schedule updated')
      setJob(data)
      setPhase('live')
      if(action || conflict || reconciled) channel.current?.postMessage({revision:data.revision})
    } catch {
      if(pending.current===controller) recover()
    } finally {
      window.clearTimeout(timeout)
      if(pending.current===controller) {
        pending.current=null
        writing.current=false
      }
    }
  }

  // Recovery always reads the server state. Never resubmit a control after a lost response.
  useEffect(()=>{
    if(!ref || !recovery || phase!=='unavailable' || document.hidden) return
    const timer=window.setTimeout(()=>void refresh(undefined,false,false,recovery.attempt),recovery.delay)
    return ()=>window.clearTimeout(timer)
  },[ref,recovery,phase])

  useEffect(()=>{
    if(!ref) return
    // Only send revision hints. Each tab verifies the actual state with FastAPI.
    if(typeof BroadcastChannel!=='undefined') {
      const peer=new BroadcastChannel(key+':'+ref.id+':'+ref.sessionKey)
      channel.current=peer
      peer.onmessage=({data})=>{
        if(Number.isSafeInteger(data?.revision)) setHint(old=>Math.max(old,data.revision))
      }
    }
    // Defer the initial read so StrictMode's discarded mount sends no request.
    const timer=window.setTimeout(()=>void refresh(),0)
    return ()=>{
      window.clearTimeout(timer)
      pending.current?.abort()
      pending.current=null
      channel.current?.close()
      channel.current=null
    }
  },[ref])
  useEffect(()=>{
    if(!ref || phase==='away') return
    function offline(){interrupt('offline')}
    function online(){if(!document.hidden) void refresh()}
    function visibility(){
      if(document.hidden) {
        if(phase!=='processing') interrupt('sync')
      } else if(phase!=='processing') void refresh()
    }
    window.addEventListener('offline',offline)
    window.addEventListener('online',online)
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      window.removeEventListener('offline',offline)
      window.removeEventListener('online',online)
      document.removeEventListener('visibilitychange',visibility)
    }
  })
  useEffect(()=>{
    if(!job || phase!=='live' || confirming || document.hidden) return
    if(hint>job.revision) {
      if(!pending.current) {
        setHint(-1)
        void refresh()
      }
      return
    }
    if(stopped && !job.nextObservationAt) return
    const deadline=job.nextObservationAt??job.nextRunAt
    const due=deadline?Date.parse(deadline)-Date.now():Infinity
    const interval=job.status==='processing'?1500:
      ['paused','failed'].includes(job.status)?30000:Math.min(30,job.interval_seconds)*1000
    const timer=window.setTimeout(()=>void refresh(undefined,true),Math.min(interval,Math.max(1500,due)))
    return ()=>window.clearTimeout(timer)
  },[job,phase,confirming,hint,stopped])

  const recoveryMessage=recovery
    ? 'Checking server status again in '+recovery.delay/1000+' s (attempt '+recovery.attempt+' of 3).'
    : ''
  return {ref,select,job,phase,stopped,refresh,interrupt,notice,clearNotice,setConfirming,recoveryMessage}
}
