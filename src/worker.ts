import type { UnlockRequest, UnlockResponse } from './useUnlocker'

// A dynamic import, so onmessage exists before the wasm file has loaded and no message gets lost.
const engine = import('./unlock')

self.onmessage = async ({ data: { id, file, passwords } }: MessageEvent<UnlockRequest>) => {
  let result: UnlockResponse['result']
  try {
    const { unlockPdf } = await engine
    const bytes = unlockPdf(new Uint8Array(await file.arrayBuffer()), passwords)
    result = bytes ? { status: 'unlocked', pdf: new Blob([bytes], { type: 'application/pdf' }) } : { status: 'needs-password' }
  } catch (error) {
    result = { status: 'error', message: `Could not be read: ${error instanceof Error ? error.message : error}` }
  }
  self.postMessage({ id, result } satisfies UnlockResponse)
}
