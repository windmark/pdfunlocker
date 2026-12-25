// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useEngine } from './useEngine'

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
  const { result } = renderHook(() => useEngine())
  const first = result.current.unlock(file, ['one'])
  const second = result.current.unlock(file, ['two'])
  const ids = FakeWorker.last.postMessage.mock.calls.map(([request]) => request.id)
  FakeWorker.last.onmessage!({ data: { id: ids[1], value: null } })
  FakeWorker.last.onmessage!({ data: { id: ids[0], error: 'broken' } })
  await expect(first).rejects.toThrow('broken')
  expect(await second).toBeNull()
})

test('answers open and later requests after a crash', async () => {
  const { result } = renderHook(() => useEngine())
  const open = result.current.unlock(file, [])
  FakeWorker.last.onerror!()
  await expect(open).rejects.toThrow('stopped')
  await expect(result.current.unlock(file, [])).rejects.toThrow('stopped')
})
