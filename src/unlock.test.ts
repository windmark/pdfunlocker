import * as mupdf from 'mupdf'
import { expect, test } from 'vitest'
import { unlockPdf } from './unlock'

function pdf(options: string) {
  const doc = new mupdf.PDFDocument()
  const font = doc.addSimpleFont(new mupdf.Font('Helvetica'))
  doc.insertPage(-1, doc.addPage([0, 0, 200, 200], 0, { Font: { F1: font } }, 'BT /F1 12 Tf 20 100 Td (Hello) Tj ET'))
  return new Uint8Array(doc.saveToBuffer(options).asUint8Array())
}

function read(bytes: Uint8Array) {
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf')
  return { encryption: doc.getMetaData('encryption'), text: doc.loadPage(0).toStructuredText('').asText().trim() }
}

const OPEN = { encryption: 'None', text: 'Hello' }

test.each(['rc4-128', 'aes-128', 'aes-256'])('removes the password from a %s file', (method) => {
  const locked = pdf(`encrypt=${method},user-password=secret,owner-password=owner`)
  expect(unlockPdf(locked, [])).toBeNull()
  expect(unlockPdf(locked, ['wrong'])).toBeNull()
  expect(read(unlockPdf(locked, ['wrong', 'secret'])!)).toEqual(OPEN)
  expect(read(unlockPdf(locked, ['owner'])!)).toEqual(OPEN)
})

test('removes restrictions without a password', () => {
  const restricted = pdf('encrypt=aes-256,owner-password=owner,permissions=0')
  expect(read(restricted).encryption).not.toBe('None')
  expect(read(unlockPdf(restricted, [])!)).toEqual(OPEN)
})

test('keeps a file that has no password', () => {
  expect(read(unlockPdf(pdf(''), [])!)).toEqual(OPEN)
})

test('throws for a file that is not a PDF', () => {
  expect(() => unlockPdf(new TextEncoder().encode('not a pdf'), [])).toThrow()
})
