import type { Input } from './input'

const hour = 3600000

export function firstTarget(input: Input) {
  return input.rows[0]![0]! + 168*hour
}

// Slice before feature extraction. Even the row at the exact target is held out.
export function windowFor(input:Input,target:number):Input {
  let low=0, high=input.rows.length
  while(low<high) {
    const middle=Math.floor((low+high)/2)
    if(input.rows[middle]![0]!<target) low=middle+1
    else high=middle
  }
  const rows=input.rows.slice(Math.max(0,low-168),low).filter(row=>row[0]!>=target-168*hour)
  return {id:input.id,target,rows}
}

export function appendObservations(input:Input,update:Input):Input {
  if(input.id!==update.id) throw Error('Use the same institution ID as the original CSV.')
  const existing=new Map(input.rows.map(row=>[row[0]!,row]))
  const extra:number[][]=[]
  for(const row of update.rows) {
    const time=row[0]!
    if(time<input.target) {
      const old=existing.get(time)
      if(!old || row.some((value,i)=>value!==old[i])) throw Error('Conflicting history at '+new Date(time).toISOString())
      continue
    }
    const expected=input.target+extra.length*hour
    if(time!==expected) throw Error('Missing observation at '+new Date(expected).toISOString())
    extra.push(row)
  }
  if(!extra.length) throw Error('No new observations. Add the next UTC hour.')
  return {id:input.id,rows:input.rows.concat(extra),target:update.target}
}
