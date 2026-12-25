// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useUnlocker } from './useUnlocker'

class FakeWorker {
  static last: FakeWorker
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.last = this }
}

beforeEach(() => vi.stubGlobal('Worker', FakeWorker))
afterEach(() => vi.unstubAllGlobals())

const file = new File([], 'a.pdf')

test('gives each answer to the request that asked for it', async () => {
  const { result } = renderHook(() => useUnlocker())
  const first = result.current(file, ['one'])
  const second = result.current(file, ['two'])
  const ids = FakeWorker.last.postMessage.mock.calls.map(([request]) => request.id)
  FakeWorker.last.onmessage!({ data: { id: ids[1], result: { status: 'needs-password' } } })
  FakeWorker.last.onmessage!({ data: { id: ids[0], result: { status: 'error', message: 'x' } } })
  expect(await first).toEqual({ status: 'error', message: 'x' })
  expect(await second).toEqual({ status: 'needs-password' })
})

test('answers open and later requests after a crash', async () => {
  const { result } = renderHook(() => useUnlocker())
  const open = result.current(file, [])
  FakeWorker.last.onerror!()
  expect((await open).status).toBe('error')
  expect((await result.current(file, [])).status).toBe('error')
})
