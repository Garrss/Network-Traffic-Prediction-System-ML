export interface ServerRef {
  id:number
  sessionKey:string
}
export interface Schedule extends ServerRef {
  id_institution:number
  revision:number
  status:string
  start:string
  interval_seconds:number
  hours:number
  elapsedHours:number
  policy:string
  limit:number
  nextTarget:string|null
  nextRunAt:string|null
  error:string|null
}
export interface Forecast {
  runId:number
  model:'Fusion 50/50'|'XGBoost'|'XGBoost Fallback'
  hourStart:string
  previousBytes?:number
  predictedBytes:number
  reservedBytes:number
  reservedMbps:number
  allocation?:{baseBytes:number;marginBytes:number;source:string;fallback:boolean;previousBusy:boolean;block:string}
  capacityUse?:{congested:boolean;wasteBytes:number;shortfallBytes:number}
  observedHours24:number
  observedBytes?:number|null
  errorBytes?:number|null
  absoluteErrorBytes?:number|null
  observationStatus?:'pending'|'available'|'missing'|'cancelled'|'unavailable'
}
export interface ModelScore {
  model:string
  evaluatedHours:number
  maeBytes:number
  rmseBytes:number
  biasBytes:number
  wape:number|null
}
export interface Detail extends Schedule {
  evaluation?:{deployed:ModelScore[];shared:ModelScore[];sharedHours:number;legacyHours:number}
  bandwidth?:{marginMethod:string;marginParameter:number;reservedBytes:number;evaluatedHours:number;congestedHours:number;congestion:number|null;
    wasteBytes:number|null;shortfallBytes:number|null}
  comparison?:{evaluatedHours:number;maeBytes:number|null;rmseBytes:number|null;wape:number|null}
  observationsReceived?:number
  nextObservationAt?:string|null
  rows:Forecast[]
  skipped:{hourStart:string;reason:string}[]
}

export function validSchedule(job:Detail,id:number) {
  if(!job || job.id!==id || !Number.isSafeInteger(job.revision) || !Number.isFinite(Date.parse(job.start)) ||
    !Number.isInteger(job.hours) || job.hours<1 || job.hours>72 || !Number.isInteger(job.elapsedHours) ||
    job.elapsedHours<0 || job.elapsedHours>job.hours || !Number.isFinite(job.interval_seconds) || job.interval_seconds<=0 ||
    !Array.isArray(job.rows) || !Array.isArray(job.skipped) ||
    !['running','paused','pending','waiting','waiting_for_data','processing','completed','cancelled','failed'].includes(job.status) ||
    (job.nextRunAt && !Number.isFinite(Date.parse(job.nextRunAt))) ||
    (job.nextObservationAt!=null && !Number.isFinite(Date.parse(job.nextObservationAt))) ||
    (job.nextTarget && !Number.isFinite(Date.parse(job.nextTarget)))) return false
  const evaluation=job.evaluation
  if(evaluation && (!Array.isArray(evaluation.deployed) || !Array.isArray(evaluation.shared) ||
    [...evaluation.deployed,...evaluation.shared].some(score=>!score || typeof score.model!=='string' ||
      ![score.maeBytes,score.rmseBytes,score.biasBytes].every(Number.isFinite) ||
      !Number.isSafeInteger(score.evaluatedHours) || (score.wape!==null && !Number.isFinite(score.wape))))) return false
  const runs=new Set<number>()
  const hours=new Set<number>()
  for(const r of job.rows) {
    if(!r) return false
    const time=Date.parse(r.hourStart)
    if(!Number.isSafeInteger(r.runId) || runs.has(r.runId) || !Number.isFinite(time) || hours.has(time) ||
      !Number.isFinite(r.reservedBytes) || r.reservedBytes<0 || !Number.isFinite(r.predictedBytes) || !Number.isFinite(r.reservedMbps)) return false
    runs.add(r.runId)
    hours.add(time)
    if(r.observedBytes!=null && (!Number.isFinite(r.observedBytes) || r.observedBytes<0)) return false
    if(r.observationStatus!==undefined && (
      !['pending','available','missing','cancelled','unavailable'].includes(r.observationStatus) ||
      (r.observationStatus==='available') !== (r.observedBytes!=null)
    )) return false
  }
  for(const r of job.skipped) {
    if(!r) return false
    const time=Date.parse(r.hourStart)
    if(!Number.isFinite(time) || hours.has(time)) return false
    hours.add(time)
  }
  return true
}

export function acceptsSnapshot(next:Detail, ref:ServerRef, prior?:Detail) {
  if(!validSchedule(next,ref.id) || !ref.sessionKey || next.sessionKey!==ref.sessionKey ||
    !Number.isSafeInteger(next.id_institution) || next.revision<0 ||
    next.rows.length+next.skipped.length!==next.elapsedHours) return false
  const start=Date.parse(next.start)
  for(const row of [...next.rows,...next.skipped]) {
    const hour=(Date.parse(row.hourStart)-start)/3600000
    if(!Number.isInteger(hour) || hour<0 || hour>=next.elapsedHours) return false
  }
  if(!prior) return true
  return prior.sessionKey===next.sessionKey && prior.id===next.id &&
    prior.id_institution===next.id_institution && prior.start===next.start &&
    prior.revision<=next.revision && prior.elapsedHours<=next.elapsedHours &&
    prior.rows.every(r=>next.rows.some(item=>item.runId===r.runId && item.hourStart===r.hourStart &&
      item.predictedBytes===r.predictedBytes && (r.observedBytes==null || item.observedBytes===r.observedBytes ||
        item.observationStatus==='unavailable')))
}

export function observationSummary(job:Detail) {
  if(job.rows.every(r=>r.observationStatus!==undefined)) {
    return {
      observations:job.rows.filter(r=>r.observationStatus==='available').length,
      missing:job.rows.filter(r=>r.observationStatus==='missing').length,
    }
  }
  // A generated prediction is not an observation. Only count closed targets.
  const latest=job.rows.reduce((time,row)=>Math.max(time,Date.parse(row.hourStart)),0)
  const cutoff=job.status==='completed'?Infinity:latest
  const closed=job.rows.filter(r=>Date.parse(r.hourStart)+3600000<=cutoff)
  const observations=job.observationsReceived??(closed.every(r=>r.observedBytes!==undefined)
    ?closed.filter(r=>r.observedBytes!=null).length:undefined)
  return {observations,missing:closed.filter(r=>r.observedBytes===null).length}
}


// Retry temporary read failures three times. Long server cooldowns require manual recovery.
export function recoveryDelay(attempt:number,retryAfter?:string|null) {
  if(attempt>=3) return null
  const backoff=2000*2**attempt
  if(!retryAfter) return backoff
  const wait=/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Date.parse(retryAfter)-Date.now()
  if(wait>60000) return null
  return Number.isFinite(wait)?Math.max(backoff,Math.ceil(wait/1000)*1000):backoff
}
