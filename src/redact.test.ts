import * as mupdf from 'mupdf'
import { expect, test } from 'vitest'
import type { Token } from './details'
import { jpegToPdf, open, readDocument, redactPdf, renderPage } from './redact'

type Extra = (doc: mupdf.PDFDocument, font: mupdf.PDFObject) => Record<string, unknown>

function make(content: string, extra: Extra = () => ({}), change?: (doc: mupdf.PDFDocument, page: mupdf.PDFPage) => void) {
  const doc = new mupdf.PDFDocument()
  const font = doc.addSimpleFont(new mupdf.Font('Helvetica'))
  doc.insertPage(-1, doc.addPage([0, 0, 400, 300], 0, { Font: { F1: font }, ...extra(doc, font) }, content))
  change?.(doc, doc.loadPage(0))
  return new Uint8Array(doc.saveToBuffer('').asUint8Array())
}
const text = (...rows: string[]) => `BT /F1 12 Tf 20 200 Td 12 TL ${rows.map((row) => `(${row}) Tj T*`).join(' ')} ET`
const read = (bytes: Uint8Array) => readDocument(open(bytes))
const words = (bytes: Uint8Array) => read(bytes).tokens.map((t) => t.text).join(' ')
const pick = (bytes: Uint8Array, wanted: string) => read(bytes).tokens.filter((t: Token) => t.text.includes(wanted))
/** All bytes of the file with every stream unpacked. */
const raw = (bytes: Uint8Array) => {
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf') as mupdf.PDFDocument
  return new TextDecoder('latin1').decode(doc.saveToBuffer('decompress').asUint8Array())
}
function brightness(bytes: Uint8Array, x: number, y: number) {
  const pixmap = open(bytes).loadPage(0).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceGray, false)
  return pixmap.getPixels()[y * pixmap.getStride() + x]
}

test('deletes a word and keeps close lines and neighbours', () => {
  const file = make(text('Above gjpy', 'Say Secret, now', 'Below'))
  const result = redactPdf(file, pick(file, 'Secret'))
  expect(words(result)).toBe('Above gjpy Say now Below')
  expect(raw(result)).not.toContain('Secret')
  const [x0, y0, x1, y1] = pick(file, 'Secret')[0].box
  expect(brightness(result, Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2))).toBe(0)
})

test.each<[string, Uint8Array]>([
  ['invisible text over a scan', make('BT 3 Tr /F1 12 Tf 20 200 Td (Say Secret now) Tj ET')],
  ['a text with a hidden description', make('BT /F1 12 Tf 20 200 Td (Say ) Tj /Span <</ActualText (Secret)>> BDC (Secret) Tj EMC ( now) Tj ET')],
  ['a form object', make('/X Do', (doc, font) => ({ XObject: { X: doc.addStream(text('Say Secret now'), { Type: doc.newName('XObject'), Subtype: doc.newName('Form'), BBox: [0, 0, 400, 300], Resources: { Font: { F1: font } } }) } }))],
  ['a note on the page', make(text('Say'), undefined, (_, page) => {
    const note = page.createAnnotation('FreeText')
    note.setRect([100, 100, 300, 130])
    note.setContents('Secret')
    note.update()
  })],
  ['a link', make(text('Say Secret now'), undefined, (doc, page) => page.createLink(pick(new Uint8Array(doc.saveToBuffer('').asUint8Array()), 'Secret')[0].box, 'mailto:Secret@example.com'))],
])('leaves nothing behind in %s', (_, file) => {
  const marks = pick(file, 'Secret')
  expect(marks).toHaveLength(1)
  const result = redactPdf(file, marks)
  expect(words(result)).toMatch(/^Say/)
  expect(raw(result)).not.toContain('Secret')
})

test('removes hidden data', () => {
  const file = make(text('Hello world'), undefined, (doc) => {
    doc.setMetaData('info:Author', 'Secret Author')
    const root = doc.getTrailer().get('Root')
    root.put('Metadata', doc.addStream('<x>Secret XMP</x>', { Type: doc.newName('Metadata') }))
    doc.addEmbeddedFile('Secret.txt', 'text/plain', 'Secret file', new Date(), new Date())
    root.put('Names', { EmbeddedFiles: { Names: ['Secret.txt', { F: 'Secret.txt' }] } })
  })
  expect(raw(file)).toContain('Secret')
  expect(raw(redactPdf(file, pick(file, 'world')))).not.toContain('Secret')
})

test('a drawn box removes pictures, lines and text', () => {
  const image: Extra = (doc) => {
    const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 40, 40], false)
    pixmap.clear(200)
    return { XObject: { I: doc.addImage(new mupdf.Image(pixmap)) } }
  }
  const file = make(`q 100 0 0 100 50 150 cm /I Do Q 60 160 m 390 170 l S ${text('Secret')}`, image)
  const result = redactPdf(file, [{ page: 0, box: [10, 40, 200, 160] }])
  expect(words(result)).toBe('')
  expect(raw(result)).not.toMatch(/390 170 l/)
  expect(brightness(result, 100, 100)).toBe(0)
  expect(brightness(result, 300, 135)).toBe(255)
})

test('reads rotated pages in the position they are shown', () => {
  const file = make(text('Say Secret now'), undefined, (_, page) => page.getObject().put('Rotate', 90))
  expect(read(file).pages[0]).toEqual({ width: 300, height: 400 })
  expect(words(redactPdf(file, pick(file, 'Secret')))).toBe('Say now')
})

test('renders a part of a page', () => {
  const jpeg = new mupdf.Image(renderPage(open(make(text('Hello'))), 0, 2, [10, 10, 110, 60]))
  expect([jpeg.getWidth(), jpeg.getHeight()]).toEqual([200, 100])
})

const jpeg = () => {
  const pixmap = open(make('0 0 1 rg 0 0 400 300 re f')).loadPage(0).toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false)
  return new Uint8Array(pixmap.asJPEG(90, false))
}

test('makes a page from a photo, and prints KOPIE over a redacted card', () => {
  const file = jpegToPdf(jpeg(), 400, 300)
  const { pages, tokens } = read(file)
  expect(pages).toEqual([{ width: 595, height: 446.25 }])
  expect(tokens).toEqual([]) // it fills the page, so it is a scan and not a picture on the page
  const before = brightness(file, 50, 50)
  const result = redactPdf(file, [{ page: 0, box: [100, 100, 200, 200] }], [{ page: 0, box: [100, 200, 500, 440], text: 'KOPIE\nfür Hotel Müller' }])
  expect(brightness(result, 150, 150)).toBe(0)
  expect(brightness(result, 50, 50)).toBe(before)
  expect(words(result)).toBe('KOPIE für Hotel Müller')
  expect(open(result).loadPage(0).getAnnotations()).toEqual([])
})

test('finds a logo and deletes its pixels', () => {
  const file = make('q 80 0 0 60 20 220 cm /Logo Do Q', (doc) => ({ XObject: { Logo: doc.addImage(new mupdf.Image(jpeg())) } }))
  const { tokens } = read(file)
  expect(tokens).toMatchObject([{ kind: 'picture', box: [20, 20, 100, 80] }])
  expect(read(redactPdf(file, tokens)).tokens).toEqual([])
})
