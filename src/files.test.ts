import { expect, test } from 'vitest'
import { formatSize, isPdf, outputName, readDrop, uniqueNames } from './files'

test('recognises PDFs by type or by name in any case', () => {
  expect(isPdf(new File([], 'scan', { type: 'application/pdf' }))).toBe(true)
  expect(isPdf(new File([], 'SCAN.PDF'))).toBe(true)
  expect(isPdf(new File([], 'notes.pdf.txt'))).toBe(false)
})

test('changes only the ending of a name', () => {
  expect(outputName('SCAN.PDF', 'unlocked')).toBe('SCAN_unlocked.pdf')
  expect(outputName('my.pdf.copy.pdf', 'redacted')).toBe('my.pdf.copy_redacted.pdf')
})

test('numbers repeated names', () => {
  expect(uniqueNames(['a.pdf', 'A.pdf', 'a (2).pdf', 'b.pdf'])).toEqual(['a.pdf', 'A (2).pdf', 'a (2) (2).pdf', 'b.pdf'])
})

test('formats sizes', () => {
  expect(formatSize(900)).toBe('1 KB')
  expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB')
})

const file = (name: string) => ({ isFile: true, isDirectory: false, file: (ok: (f: File) => void) => ok(new File([], name)) })
const broken = { isFile: true, isDirectory: false, file: (_: unknown, fail: (e: Error) => void) => fail(new Error('gone')) }
const folder = (batches: unknown[][]) => ({
  isFile: false,
  isDirectory: true,
  createReader: () => {
    const left = [...batches, []]
    return { readEntries: (ok: (entries: unknown[]) => void) => ok(left.shift()!) }
  },
})
const drop = (...entries: unknown[]) =>
  ({ items: entries.map((entry) => ({ webkitGetAsEntry: () => entry })), files: [] }) as unknown as DataTransfer

test('reads nested folders in batches and counts what it cannot read', async () => {
  const result = await readDrop(drop(folder([[file('a.pdf'), broken], [folder([[file('b.pdf')]])]]), file('c.pdf')))
  expect(result.files.map((f) => f.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf'])
  expect(result.unreadable).toBe(1)
})
