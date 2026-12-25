import { useEffect, useState } from 'react'
import type { engine } from './engine'

export type Engine = typeof engine
export interface Request { id: number; method: keyof Engine; args: unknown[] }
export interface Response { id: number; value?: unknown; error?: string }

const CRASHED = 'The PDF engine stopped. Reload the page and try again.'

function createClient() {
  let worker: Worker | undefined
  let nextId = 0
  const waiting = new Map<number, { resolve: (value: never) => void; reject: (error: Error) => void }>()

  function start() {
    const own = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker = own
    own.onmessage = ({ data }: MessageEvent<Response>) => {
      const call = waiting.get(data.id)
      waiting.delete(data.id)
      if (data.error === undefined) call?.resolve(data.value as never)
      else call?.reject(new Error(data.error))
    }
    own.onerror = () => {
      worker = undefined
      waiting.forEach(({ reject }) => reject(new Error(CRASHED)))
      waiting.clear()
    }
    return () => {
      own.terminate()
      worker = undefined
    }
  }
  const call = (method: keyof Engine) => (...args: unknown[]) => new Promise<never>((resolve, reject) => {
    if (!worker) return reject(new Error(CRASHED))
    const id = nextId++
    waiting.set(id, { resolve, reject })
    worker.postMessage({ id, method, args } satisfies Request)
  })
  const engine: Engine = { unlock: call('unlock'), fromPhoto: call('fromPhoto'), read: call('read'), render: call('render'), redact: call('redact') }
  return { start, engine }
}

/** Runs MuPDF in a worker, so a large file does not freeze the page. Each call rejects with a message for the user. */
export function useEngine(): Engine {
  const [client] = useState(createClient)
  useEffect(() => client.start(), [client])
  return client.engine
}
