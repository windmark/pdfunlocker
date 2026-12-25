import type { Request, Response } from './useEngine'

// A dynamic import, so onmessage exists before the wasm file has loaded and no message gets lost.
const loading = import('./engine')
let queue: Promise<unknown> = Promise.resolve()

async function run({ id, method, args }: Request): Promise<Response> {
  try {
    const { engine } = await loading
    const call = engine[method] as (...args: unknown[]) => Promise<unknown>
    return { id, value: await call(...args) }
  } catch (error) {
    return { id, error: error instanceof Error ? error.message : String(error) }
  }
}

// One at a time, because the calls share the open document.
self.onmessage = ({ data }: MessageEvent<Request>) => {
  queue = queue.then(() => run(data)).then((response) => self.postMessage(response))
}
