import data from './history.json' with { type: 'json' }
import type { Input } from '../application/input'

export const institutions = Object.keys(data)
export function historical(id: string, target: number): Input {
  const history = (data as Record<string,number[][]>)[id] ?? []
  return {id,target,rows: history.filter(row => row[0]! >= target-168*3600000 && row[0]! < target)}
}

export function observed({id,target}:Input) {
  return (data as Record<string,number[][]>)[id]?.find(row=>row[0]===target)?.[1]
}



export function splitWindow(window: Input, target: number) {
  if (window.target !== target + 3600000) throw new Error('Unexpected history boundary')
  const input = {
    id: window.id, target,
    rows: window.rows.filter(row => row[0]! >= target - 168 * 3600000 && row[0]! < target),
  }
  return { input, actual: window.rows.find(row => row[0] === target)?.[1] }
}
