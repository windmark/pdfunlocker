// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { App } from './App'
import type { Rect, Token } from './details'
import { load, save } from './storage'
import { draw } from './testing'
import type { Engine } from './useEngine'

const TEXTS: [string, Token['kind']?][] = [['Hello'], ['Max Mustermann', 'name'], ['10,00 EUR', 'amount'], ['Max Mustermann', 'name'], ['4471', 'number'], ['2206']]
const tokens = TEXTS.map(([text, kind], id): Token => {
  const box: Rect = [10, id * 20, 60, id * 20 + 10]
  return { id, text, kind, page: 0, line: id, block: id < 3 ? 0 : 1, box, core: box }
})

/** Files with "locked" in the name open with "secret". Files with "bad" in the name are broken. */
const engine = vi.hoisted(() => ({
  unlock: vi.fn<Engine['unlock']>(async (file, passwords) => {
    if (file.name.includes('bad')) throw new Error('no objects found')
    if (file.name.includes('locked') && !passwords.includes('secret')) return null
    return { pdf: new Blob(), wasEncrypted: file.name.includes('locked'), brokeSignature: file.name.includes('signed') }
  }),
  fromPhoto: vi.fn<Engine['fromPhoto']>(async () => new Blob()),
  read: vi.fn<Engine['read']>(),
  render: vi.fn<Engine['render']>(async () => new Blob()),
  redact: vi.fn<Engine['redact']>(async () => new Blob(['redacted'])),
}))
vi.mock('./useEngine', () => ({ useEngine: () => engine }))
engine.read.mockImplementation(async () => ({ pages: [{ width: 100, height: 140 }], tokens }))

beforeEach(() => {
  engine.redact.mockClear()
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} })
})
afterEach(async () => {
  cleanup()
  history.replaceState(null, '')
  await save(await load(), [])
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
  expect(await screen.findAllByText('No password needed')).toHaveLength(2)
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
  expect(await screen.findByText('Could not be read: no objects found')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Download all (2)' })).toBeTruthy()
})

test('says when there is no PDF', () => {
  select('notes.txt')
  expect(screen.getByText('No PDF files found.')).toBeTruthy()
  expect(screen.getByText('Drop your PDFs here')).toBeTruthy()
})

test('takes drops anywhere on the page while the list is shown', async () => {
  select('a.pdf')
  await screen.findByText('No password needed')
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
  await waitFor(() => expect(screen.getAllByText('No password needed')).toHaveLength(2))
  expect(screen.getAllByText(/^This file was signed/)).toHaveLength(1)
})

/** The boxes on the page react to the keyboard like to a tap. */
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
async function redactFirst(...names: string[]) {
  render(<App />)
  press('Redact')
  add(...names)
}
/** Turns on the two names and the number. */
async function pickThree() {
  await screen.findByText('Nothing redacted yet')
  press('Name 2')
  press('Reference number 1')
  expect(screen.getByText('3 details will be redacted')).toBeTruthy()
}

test('opens a single file at once and redacts nothing until a type is on', async () => {
  await redactFirst('a.pdf')
  await pickThree()
  press('Amount 1')
  expect(screen.getByText('4 details will be redacted')).toBeTruthy()
  press('Undo')
  expect(screen.getByText('3 details will be redacted')).toBeTruthy()
})

test('redacts the same text and similar numbers together', async () => {
  await redactFirst('a.pdf')
  await screen.findByText('Nothing redacted yet')
  fireEvent.click(screen.getAllByRole('button', { name: 'Name: Max Mustermann' })[0])
  press('Redact 2')
  press('Reference number: 4471')
  fireEvent.click(screen.getByLabelText('Everything like #### (2)'))
  press('Redact 2')
  expect(screen.getByText('4 details will be redacted')).toBeTruthy()
})

test('finds text that has no box yet', async () => {
  await redactFirst('a.pdf')
  await screen.findByText('Nothing redacted yet')
  press('Find text')
  fireEvent.change(screen.getByLabelText('Text to redact'), { target: { value: 'hel' } })
  press('Redact 1')
  expect(screen.getByText('1 detail will be redacted')).toBeTruthy()
})

test('sends only the checked details to the engine and tells what is left', async () => {
  await redactFirst('a.pdf')
  await pickThree()
  press('Check 3')
  press('Keep visible')
  expect(screen.getByText('2 of 3')).toBeTruthy()
  press('Redact')
  press('Redact')
  expect(await screen.findByText('Your copy is ready')).toBeTruthy()
  expect(engine.redact.mock.calls[0][1]).toEqual([tokens[3], tokens[4]])
  expect(screen.getByText(/“Max Mustermann” is still visible in 1 other place$/)).toBeTruthy()
})

test('keeps the work on each file in the list and offers only finished files', async () => {
  await redactFirst('a.pdf', 'b.pdf')
  await waitFor(() => expect(screen.getAllByText('Nothing redacted yet')).toHaveLength(2))
  fireEvent.click(screen.getByText('a.pdf'))
  await pickThree()
  press('Back to the files')
  expect(await screen.findByText('3 to redact, not finished')).toBeTruthy()
  expect(screen.queryByLabelText('Download a.pdf')).toBeNull()
  press('Unlock')
  expect(screen.queryByLabelText('Download a.pdf')).toBeNull()
  expect(screen.getByLabelText('Download b.pdf')).toBeTruthy()

  press('Redact a.pdf')
  press('Check 3')
  press('Skip the check and finish')
  await screen.findByText('Your copy is ready')
  press('Next file')
  await screen.findByText('Nothing redacted yet')
  press('Back to the files')
  expect(await screen.findByText('3 redacted')).toBeTruthy()
  expect(screen.getByLabelText('Download a.pdf')).toBeTruthy()

  press('Clear all')
  expect(screen.getByText('a.pdf')).toBeTruthy()
  press('Clear all and lose your changes?')
  expect(screen.queryByText('a.pdf')).toBeNull()
})

test('a failed copy is not offered', async () => {
  engine.redact.mockRejectedValueOnce(new Error('Text is left under a box on page 1.'))
  await redactFirst('a.pdf')
  await pickThree()
  press('Check 3')
  press('Skip the check and finish')
  expect((await screen.findByRole('alert')).textContent).toContain('No copy was made: Text is left')
  press('Back to the files')
  expect(await screen.findByText('3 to redact, not finished')).toBeTruthy()
})

test('a finished file can be edited again', async () => {
  await redactFirst('a.pdf')
  await pickThree()
  press('Check 3')
  press('Skip the check and finish')
  await screen.findByText('Your copy is ready')
  press('Edit')
  press('Amount 1')
  expect(screen.getByText('4 details will be redacted')).toBeTruthy()
  press('Back to the files')
  expect(await screen.findByText('4 to redact, not finished')).toBeTruthy()
})

test('fills in the payslip fields for a landlord and nothing for a loan', async () => {
  const words = ['Gehaltsabrechnung', 'Steuerklasse:', '4', 'Konfession:', 'rk', 'Kirchensteuer:', '67,37', 'Netto:', '3.202,37', 'Lohnsteuer:', '842,16']
  const payslip = words.map((text, id): Token => {
    const box: Rect = [id % 2 ? 0 : 60, Math.ceil(id / 2) * 20, id % 2 ? 50 : 100, Math.ceil(id / 2) * 20 + 10]
    return { id, text, page: 0, line: id, block: 0, box, core: box }
  })
  engine.read.mockResolvedValueOnce({ pages: [{ width: 100, height: 140 }], tokens: payslip })
  await redactFirst('a.pdf')
  fireEvent.click(await screen.findByText('German payslip'))
  press(/^Landlord/)
  expect(screen.getByRole('button', { name: 'Religion' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.getByRole('button', { name: 'Net pay' }).getAttribute('aria-pressed')).toBe('false')
  expect(screen.getByText(/^Not found: Staff number/)).toBeTruthy()
  press('Continue')
  expect(screen.getByText('4 details will be redacted')).toBeTruthy()
  fireEvent.click(screen.getByText('German payslip'))
  press(/^Loan/)
  press('Continue')
  expect(screen.getByText('Nothing redacted yet')).toBeTruthy()
})

test('a tap on a bank booking switches all its lines', async () => {
  engine.read.mockResolvedValueOnce({ pages: [{ width: 600, height: 800 }], tokens: draw(`
Kontoauszug 12/2026
01.12.2026  Gehalt Dezember   3.202,37
02.12.2026  Lastschrift         -48,20
            Rathaus Apotheke`) })
  await redactFirst('a.pdf')
  fireEvent.click(await screen.findByText('Bank statement'))
  press(/^Landlord/)
  expect(screen.getByRole('button', { name: 'Salary' }).getAttribute('aria-pressed')).toBe('false')
  press('Text: Lastschrift')
  expect(screen.getByRole('button', { name: 'Expenses' }).getAttribute('aria-pressed')).toBe('false')
  press('Date: 01.12.2026')
  expect(screen.getByRole('button', { name: 'Salary' }).getAttribute('aria-pressed')).toBe('true')
})

test('takes a photo of an ID card only for redaction', async () => {
  select('card.jpg')
  expect(screen.getByText('No PDF files found.')).toBeTruthy()
  press('Redact')
  engine.read.mockResolvedValueOnce({ pages: [{ width: 100, height: 140 }], tokens: [] })
  add('card.jpg')
  fireEvent.click(await screen.findByText('German ID card'))
  press(/^Opening a bank account/)
  expect(screen.getByText(/^Drag from the top left/)).toBeTruthy()
})

test('a type that was not recognised can be picked by hand', async () => {
  await redactFirst('a.pdf')
  fireEvent.click(await screen.findByText('Use a template'))
  press('Tax assessment')
  press(/^Landlord/)
  expect(screen.getByText(/^Not found: Tax numbers/)).toBeTruthy()
})

/** Closes the page and opens it again. */
async function reload() {
  await save([], []) // waits for the writes before it
  cleanup()
  render(<App />)
}

test('a reload keeps the files, the open one and its redactions, but no password', async () => {
  await redactFirst('a.pdf', 'locked.pdf')
  fireEvent.click(await screen.findByText('Nothing redacted yet'))
  await pickThree()
  await reload()
  expect(await screen.findByText('3 details will be redacted')).toBeTruthy()
  press('Undo')
  expect(screen.getByText('2 details will be redacted')).toBeTruthy()
  press('Check 2')
  press('Skip the check and finish')
  await screen.findByText('Your copy is ready')
  await reload()
  expect(await screen.findByText('Your copy is ready')).toBeTruthy()
  press('Back to the files')
  expect(await screen.findByText('2 redacted')).toBeTruthy()
  submit('Password for locked.pdf', 'secret')
  expect(await screen.findByText('Nothing redacted yet')).toBeTruthy()
  const saved = await load()
  expect(saved.map(({ name }) => name)).toEqual(['a.pdf', 'locked.pdf'])
  expect(await saved[0].redaction!.result!.text()).toBe('redacted')
  expect(JSON.stringify(saved)).not.toContain('secret')
})

test('removes one file, and asks first when it has changes', async () => {
  await redactFirst('a.pdf', 'b.pdf')
  await waitFor(() => expect(screen.getAllByText('Nothing redacted yet')).toHaveLength(2))
  fireEvent.click(screen.getByText('a.pdf'))
  await pickThree()
  press('Back to the files')
  await screen.findByText('b.pdf')
  press('Remove b.pdf')
  expect(screen.queryByText('b.pdf')).toBeNull()
  press('Remove a.pdf')
  press('Keep')
  expect(screen.getByText('a.pdf')).toBeTruthy()
  press('Remove a.pdf')
  press('Remove')
  expect(screen.queryByText('a.pdf')).toBeNull()
  await reload()
  expect(await load()).toEqual([])
  expect(screen.getByText('Drop your PDFs or photos here')).toBeTruthy()
})
