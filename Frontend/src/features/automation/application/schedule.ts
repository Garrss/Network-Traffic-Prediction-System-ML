export interface Schedule {
  id:number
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
  predictedBytes:number
  reservedMbps:number
  observedHours24:number
  observedBytes?:number|null
}
export interface Detail extends Schedule {
  observationsReceived?:number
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
    (job.nextTarget && !Number.isFinite(Date.parse(job.nextTarget)))) return false
  const runs=new Set<number>()
  const hours=new Set<number>()
  for(const r of job.rows) {
    const time=Date.parse(r.hourStart)
    if(!Number.isSafeInteger(r.runId) || runs.has(r.runId) || !Number.isFinite(time) || hours.has(time) ||
      !Number.isFinite(r.predictedBytes) || !Number.isFinite(r.reservedMbps)) return false
    runs.add(r.runId)
    hours.add(time)
  }
  for(const r of job.skipped) {
    const time=Date.parse(r.hourStart)
    if(!Number.isFinite(time) || hours.has(time)) return false
    hours.add(time)
  }
  return true
}

export function observationSummary(job:Detail) {
  // A generated prediction is not an observation. Only count closed targets.
  const latest=job.rows.reduce((time,row)=>Math.max(time,Date.parse(row.hourStart)),0)
  const cutoff=job.status==='completed'?Infinity:latest
  const closed=job.rows.filter(r=>Date.parse(r.hourStart)+3600000<=cutoff)
  const observations=job.observationsReceived??(closed.every(r=>r.observedBytes!==undefined)
    ?closed.filter(r=>r.observedBytes!=null).length:undefined)
  return {observations,missing:closed.filter(r=>r.observedBytes===null).length}
}
