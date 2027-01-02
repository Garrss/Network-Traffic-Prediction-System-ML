import { useCallback, useEffect, useRef, useState } from 'react'
import { acceptsSnapshot, type Detail, type ServerRef } from '../application/schedule'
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
  const [hint,setHint] = useState(-1)
  const stopped = job?.status==='completed' || job?.status==='cancelled'

  const interrupt = useCallback((next:Phase)=>{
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
    setHint(-1)
    setJob(undefined)
    setRef(next)
    try {
      if(next) sessionStorage.setItem(key,JSON.stringify(next))
      else sessionStorage.removeItem(key)
    } catch { /* Keep the active schedule in memory. */ }
  },[interrupt])

  async function refresh(action?:string,poll=false,conflict=false) {
    if(!ref || (action && (!job || phase!=='live' || stopped))) return
    if(!navigator.onLine) return interrupt('offline')
    if(pending.current) {
      if(poll || writing.current) return
      pending.current.abort()
    }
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
      if(response.status===404) {
        select(null)
        setNotice('Schedule no longer available. Select a saved schedule.')
        return
      }
      if(response.status===409 && action) {
        // Never replay a mutation against a newer revision.
        pending.current=null
        writing.current=false
        await refresh(undefined,false,true)
        return
      }
      if(response.status===409) return interrupt('conflict')
      if(!response.ok) throw Error('Schedule unavailable')
      const data:Detail=await response.json()
      if(pending.current!==controller) return
      if(!acceptsSnapshot(data,ref,job)) return interrupt('conflict')
      data.rows.sort((a,b)=>Date.parse(a.hourStart)-Date.parse(b.hourStart))
      if(conflict)
        setNotice('Schedule changed. Review the latest state before trying again.')
      else if(job && data.status==='completed' && job.status!=='completed')
        setNotice('Schedule complete · '+data.rows.length+' forecasts · '+data.skipped.length+' skipped')
      else if(job && data.rows.length>job.rows.length)
        setNotice('Forecast ready · '+data.rows.at(-1)!.hourStart.slice(0,16).replace('T',' ')+' UTC')
      else if(job && !poll) setNotice('Schedule updated')
      setJob(data)
      setPhase('live')
      if(action || conflict) channel.current?.postMessage({revision:data.revision})
    } catch(err) {
      if(pending.current===controller) interrupt(err instanceof TypeError || controller.signal.aborted?'offline':'unavailable')
    } finally {
      window.clearTimeout(timeout)
      if(pending.current===controller) {
        pending.current=null
        writing.current=false
      }
    }
  }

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

  return {ref,select,job,phase,stopped,refresh,interrupt,notice,clearNotice,setConfirming}
}
