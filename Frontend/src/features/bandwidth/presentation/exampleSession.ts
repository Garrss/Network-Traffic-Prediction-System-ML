import type { Session } from './SimulationPlayer'

// The Figma example uses the Shared 5% Fusion policy, with a 200% margin.
export async function exampleSession(elapsedHours:number, status?:string):Promise<Session> {
  const {default: history} = await import('../../forecast/infrastructure/replay.json')
  const start = '2024-07-10T12:00:00Z'
  const rows = history.filter(r=>r.institutionId==='241' && Date.parse(r.hourStart)>=Date.parse(start))
    .sort((a,b)=>Date.parse(a.hourStart)-Date.parse(b.hourStart)).slice(0,elapsedHours).map(r=>{
      const reservedBytes = 3*r.predictedBytes
      return {...r,model:'fusion',fallback:false,reservedBytes,reservedMbps:reservedBytes*8/3.6e9,
        shortfallBytes:Math.max(0,r.observedBytes-reservedBytes)}
    })
  const sum = (value:(r:Session['rows'][number])=>number)=>rows.reduce((a,r)=>a+value(r),0)
  const error = (r:Session['rows'][number])=>Math.abs(r.predictedBytes-r.observedBytes)
  const observed = sum(r=>r.observedBytes)
  return {id:241,id_institution:241,start,elapsedHours,hours:24,policy:'fusion',population:'shared',source:'example',
    limit:.05,revision:elapsedHours,skipped:[],rows,
    status:elapsedHours===24?'completed':status ?? (elapsedHours?'paused':'pending'),
    metrics:{targets:rows.length,fallbackHours:0,congestion:rows.length?rows.filter(r=>r.shortfallBytes>0).length/rows.length:null,
      reservedGB:sum(r=>r.reservedBytes)/1e9,wasteGB:sum(r=>Math.max(0,r.reservedBytes-r.observedBytes))/1e9,
      shortfallGB:sum(r=>r.shortfallBytes)/1e9,maeGB:rows.length?sum(error)/rows.length/1e9:null,
      rmseGB:rows.length?Math.sqrt(sum(r=>error(r)**2)/rows.length)/1e9:null,wape:observed?sum(error)/observed:null}}
}
