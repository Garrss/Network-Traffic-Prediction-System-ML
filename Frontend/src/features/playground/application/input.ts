import models from '../infrastructure/metadata.json' with { type: 'json' }

export const HOUR = 3600000
export const header = 'timestamp,id_institution,n_bytes,n_flows,n_packets,tcp_udp_ratio_bytes,tcp_udp_ratio_packets,dir_ratio_bytes,dir_ratio_packets'
export const columns = header.split(',')
export type Input = { id: string; target: number; rows: number[][] }
export type Model = 'Auto' | 'Fusion 50/50' | 'XGBoost' | 'LSTM ensemble'

export async function readCSV(file: File): Promise<Input> {
  if (!/\.csv$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw Error('Select a CSV file up to 5 MB.')
  }
  return parseCSV(await file.text())
}

export function parseCSV(text: string): Input {
  const [first,...lines] = text.trim().split(/\r?\n/)
  const fields = (line: string) => line.split(',').map(v => v.trim().replace(/^"([^"]*)"$/, '$1'))
  const names = fields(first!)
  if (names.length !== columns.length || columns.some(k => !names.includes(k))) throw Error('Use the nine columns in the CSV template.')
  if (!lines.length) throw Error('Add hourly observations below the header.')
  let id = ''
  const seen = new Set<number>()
  const rows = lines.map((line,i) => {
    const values = fields(line)
    const [stamp,key,...metrics] = columns.map(k=>values[names.indexOf(k)] ?? '')
    function fail(reason: string): never { throw Error('Row ' + (i+2) + ' · ' + reason) }
    if (values.length !== columns.length) fail('Expected nine columns.')
    if (!/^\d+$/.test(key!) || (i && key !== id)) fail('Use one numeric institution ID per file.')
    id = key!
    const ms = Date.parse(stamp!)
    if (!Number.isFinite(ms) || !/^\d{4}-\d\d-\d\dT\d\d:00:00(?:\.000)?(?:Z|\+00:00)$/.test(stamp!) ||
        new Date(ms).toISOString().slice(0,19) !== stamp!.slice(0,19)) fail('Expected an hourly UTC timestamp such as 2024-07-10T11:00:00Z.')
    if (seen.has(ms)) fail('Duplicate timestamp.')
    seen.add(ms)
    return [ms,...metrics.map((s,j) => {
      const n = Number(s)
      if (!/^\d+(?:\.\d+)?$/.test(s) || (j < 3 ? !Number.isSafeInteger(n) : n > 1))
        fail(columns[j+2] + (j < 3 ? ' must be a nonnegative integer.' : ' must be between 0 and 1.'))
      return n
    })]
  }).sort((a,b)=>a[0]!-b[0]!)
  return { id, rows, target: rows.at(-1)![0]! + HOUR }
}

export function toCSV({id,rows}: Input) {
  return [header,...rows.map(([ms,...values])=>[new Date(ms!).toISOString().replace('.000',''),id,...values].join(','))].join('\n')
}

export function validate({id,target,rows}: Input, source: 'csv' | 'historical' = 'csv') {
  const profile = (models.profiles as Record<string,number>)[id]
  const history = new Map(rows.map(r=>[r[0]!,r]))
  const lag = (n:number) => history.get(target-n*HOUR)?.[1] ?? NaN
  const sequence = Array.from({length:24},(_,i)=>lag(24-i))
  const count = sequence.filter(Number.isFinite).length
  const previous = history.get(target-HOUR)
  const weekly = lag(168)
  const error = !rows.length ? 'No historical observations for this target.'
    : profile === undefined ? 'Unknown CESNET institution. Use an ID with a training profile.'
    : !previous ? 'Missing previous hour. Select a different target.'
    : source === 'csv' && !Number.isFinite(weekly) ? 'Missing weekly lag. Include the observation exactly 168 hours before the target.' : ''
  return {profile,previous,weekly,count,sequence,error}
}

const prague = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export function features(input:Input, source: 'csv' | 'historical' = 'csv') {
  const {profile,previous,weekly,count,sequence:s,error} = validate(input, source)
  if (error) throw Error(error)
  const mean = (v:number[])=>v.reduce((a,b)=>a+b,0)/v.length
  const avg = mean(s)
  const prior = s[23]!
  const local = prague.format(input.target)
  const day = local.slice(0,10)
  const weekday = (new Date(day).getUTCDay()+6)%7
  const h = 2*Math.PI*Number(local.slice(11,13))/24
  const w = 2*Math.PI*weekday/7
  // Keep the exact column order from frozen_config.json. Missing hours follow the trained tree branches.
  return Float32Array.from([prior,s[0]!,weekly,avg,Math.sqrt(mean(s.map(x=>(x-avg)**2))),count,
    Math.sin(h),Math.cos(h),Math.sin(w),Math.cos(w),Number(weekday>=5),Number(models.holidays.includes(day)),
    ...previous!.slice(2),s[22]!,s[21]!,prior-s[22]!,mean(s.slice(-3)),mean(s.slice(-6)),avg>0?prior/avg:NaN,profile!])
}
