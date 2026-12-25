import { useCallback, useEffect, useRef } from 'react'

export type UnlockResult =
  | { status: 'unlocked'; pdf: Blob; brokeSignature: boolean }
  | { status: 'needs-password' }
  | { status: 'error'; message: string }

export interface UnlockRequest { id: number; file: File; passwords: string[] }
export interface UnlockResponse { id: number; result: UnlockResult }

const CRASHED: UnlockResult = { status: 'error', message: 'The PDF engine stopped. Reload the page and try again.' }

/** Runs MuPDF in a worker, so a large file does not freeze the page. */
export function useUnlocker() {
  const worker = useRef<Worker>(null)
  const pending = useRef(new Map<number, (result: UnlockResult) => void>())
  const nextId = useRef(0)

  useEffect(() => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const waiting = pending.current
    w.onmessage = ({ data }: MessageEvent<UnlockResponse>) => {
      waiting.get(data.id)?.(data.result)
      waiting.delete(data.id)
    }
    w.onerror = () => {
      worker.current = null
      waiting.forEach((resolve) => resolve(CRASHED))
      waiting.clear()
    }
    worker.current = w
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [])

  return useCallback((file: File, passwords: string[]) => new Promise<UnlockResult>((resolve) => {
    if (!worker.current) return resolve(CRASHED)
    const id = nextId.current++
    pending.current.set(id, resolve)
    worker.current.postMessage({ id, file, passwords } satisfies UnlockRequest)
  }), [])
}
