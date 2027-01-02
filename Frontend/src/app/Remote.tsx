import { useEffect, useState, type ReactNode } from 'react'
import { LoadingPanel, RecoveryPanel } from './PageState'

export async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const requestSignal = path.startsWith('/automatic')
    ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : signal
  const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api/v1') + path, { signal:requestSignal })
  if (!response.ok) throw new Error('API unavailable')
  return response.json()
}

type Loader<T> = (signal: AbortSignal) => Promise<T>

export function useRemote<T>(load: Loader<T>, label: string) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ load: Loader<T>; attempt: number; data?: T }>()
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal).then(
      data => { if (!controller.signal.aborted) setResult({ load, attempt, data }) },
      () => { if (!controller.signal.aborted) setResult({ load, attempt }) },
    )
    return () => controller.abort()
  }, [load, attempt])

  if (result?.load !== load || result.attempt !== attempt) {
    return { status: <LoadingPanel label={`Loading ${label}…`} /> }
  }
  const retry = () => setAttempt(n => n + 1)
  if (result.data === undefined) return {
    retry,
    status: <RecoveryPanel title={`Could not load ${label}.`} retry={retry} />,
  }
  return { data: result.data }
}

export function Remote<T>({ load, label, children }: {
  load: Loader<T>; label: string; children: (data: T) => ReactNode
}) {
  const { status, data } = useRemote(load, label)
  return status ?? children(data!)
}
