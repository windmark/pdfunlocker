// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import type { UnlockResult } from './useUnlocker'

const unlock = vi.fn<(file: File, passwords: string[]) => Promise<UnlockResult>>()
vi.mock('./useUnlocker', () => ({ useUnlocker: () => unlock }))
afterEach(cleanup)

/** Files with "locked" in the name open with "secret". Files with "bad" in the name are broken. */
unlock.mockImplementation(async (file, passwords) => {
  if (file.name.includes('bad')) return { status: 'error', message: 'no objects found' }
  if (file.name.includes('locked') && !passwords.includes('secret')) return { status: 'needs-password' }
  return { status: 'unlocked', pdf: new Blob(), brokeSignature: file.name.includes('signed') }
})

function select(...names: string[]) {
  render(<App />)
  add(...names)
}

function add(...names: string[]) {
  fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: names.map((name) => new File([], name)) } })
}

function submit(label: string | RegExp, password: string) {
  const input = screen.getByLabelText(label)
  fireEvent.change(input, { target: { value: password } })
  fireEvent.submit(input.closest('form')!)
}

test('unlocks files without a password at once', async () => {
  select('a.pdf', 'B.PDF', 'notes.txt')
  expect(await screen.findAllByText('Unlocked')).toHaveLength(2)
  expect(screen.queryByText('notes.txt')).toBeNull()
  expect(screen.getByRole('button', { name: 'Download all (2)' })).toBeTruthy()
})

test('keeps the typed password after a wrong attempt', async () => {
  select('locked.pdf')
  await screen.findByText('1 file requires a password')
  submit('Password for locked.pdf', 'wrong')
  expect(await screen.findByText('Incorrect password')).toBeTruthy()
  expect(screen.getByLabelText<HTMLInputElement>('Password for locked.pdf').value).toBe('wrong')
  submit('Password for locked.pdf', 'secret')
  expect(await screen.findByText('Unlocked')).toBeTruthy()
})

test('uses one password for all files, or one for each', async () => {
  select('locked1.pdf', 'locked2.pdf', 'locked3.pdf')
  await screen.findByText('3 files require a password')
  fireEvent.click(screen.getByLabelText('Same for all'))
  submit('Password for locked2.pdf', 'secret')
  await screen.findByText('2 files require a password')
  fireEvent.click(screen.getByLabelText('Same for all'))
  submit('Password for all files', 'secret')
  await waitFor(() => expect(screen.getAllByText('Unlocked')).toHaveLength(3))
})

test('offers the unlocked files when another file fails', async () => {
  select('a.pdf', 'b.pdf', 'bad.pdf')
  expect(await screen.findByText('no objects found')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Download all (2)' })).toBeTruthy()
})

test('says when there is no PDF', () => {
  select('notes.txt')
  expect(screen.getByText('No PDF files found.')).toBeTruthy()
  expect(screen.getByText('Drop your PDFs here')).toBeTruthy()
})

test('takes drops anywhere on the page while the list is shown', async () => {
  select('a.pdf')
  await screen.findByText('Unlocked')
  fireEvent.drop(screen.getByRole('main'), { dataTransfer: { items: [], files: [new File([], 'b.pdf')] } })
  expect(await screen.findByText('b.pdf')).toBeTruthy()
})

test('tries a password that worked on the next files, until the list is cleared', async () => {
  select('locked1.pdf')
  await screen.findByText('1 file requires a password')
  submit('Password for locked1.pdf', 'secret')
  await screen.findByText('Unlocked')
  add('locked2.pdf')
  await waitFor(() => expect(screen.getAllByText('Unlocked')).toHaveLength(2))
  fireEvent.click(screen.getByText('Clear all'))
  add('locked3.pdf')
  expect(await screen.findByText('Password required')).toBeTruthy()
})

test('warns when a signature is no longer valid', async () => {
  select('signed.pdf', 'a.pdf')
  await waitFor(() => expect(screen.getAllByText('Unlocked')).toHaveLength(2))
  expect(screen.getAllByText(/^This file was signed/)).toHaveLength(1)
})
