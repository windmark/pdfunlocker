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
  expect(read(unlockPdf(locked, ['wrong', 'secret'])!.bytes)).toEqual(OPEN)
  expect(read(unlockPdf(locked, ['owner'])!.bytes)).toEqual(OPEN)
})

test('removes restrictions without a password', () => {
  const restricted = pdf('encrypt=aes-256,owner-password=owner,permissions=0')
  expect(read(restricted).encryption).not.toBe('None')
  expect(read(unlockPdf(restricted, [])!.bytes)).toEqual(OPEN)
})

/** Signed in the two ways that occur: on the field itself, or on a child that takes its type from the parent. */
function signed(options: string, nested: boolean, value = true) {
  const doc = new mupdf.PDFDocument()
  doc.insertPage(-1, doc.addPage([0, 0, 200, 200], 0, {}, ''))
  const signature = value ? { V: { Type: doc.newName('Sig') } } : {}
  const field = nested ? { FT: doc.newName('Sig'), Kids: [doc.addObject(signature)] } : { FT: doc.newName('Sig'), ...signature }
  doc.getTrailer().get('Root').put('AcroForm', { Fields: [doc.addObject(field)] })
  return new Uint8Array(doc.saveToBuffer(options).asUint8Array())
}

const LOCK = 'encrypt=aes-256,user-password=secret,owner-password=owner'

test('tells when it breaks a signature', () => {
  expect(unlockPdf(signed(LOCK, false), ['secret'])!.brokeSignature).toBe(true)
  expect(unlockPdf(signed(LOCK, true), ['secret'])!.brokeSignature).toBe(true)
  expect(unlockPdf(signed(LOCK, false, false), ['secret'])!.brokeSignature).toBe(false)
  expect(unlockPdf(pdf(LOCK), ['secret'])!.brokeSignature).toBe(false)
})

test('returns a file without encryption unchanged, so its signature stays valid', () => {
  const file = signed('', false)
  expect(unlockPdf(file, [])).toEqual({ bytes: file, wasEncrypted: false, brokeSignature: false })
})

test('throws for a file that is not a PDF', () => {
  expect(() => unlockPdf(new TextEncoder().encode('not a pdf'), [])).toThrow()
})
