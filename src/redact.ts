import * as mupdf from 'mupdf'
import { toTokens, type Line, type Rect, type Token } from './details'

export interface PageSize { width: number; height: number }
export interface Mark { page: number; box: Rect; core?: Rect }
export interface Stamp { page: number; box: Rect; text: string }

const { REDACT_IMAGE_NONE, REDACT_IMAGE_PIXELS, REDACT_LINE_ART_NONE, REDACT_LINE_ART_REMOVE_IF_COVERED, REDACT_LINE_ART_REMOVE_IF_TOUCHED, REDACT_TEXT_NONE, REDACT_TEXT_REMOVE } = mupdf.PDFPage

/** Opens a PDF with form fields and notes as normal page content, so nothing hides in them. */
export function open(bytes: Uint8Array): mupdf.PDFDocument {
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf') as mupdf.PDFDocument
  doc.bake(true, true)
  return doc
}

function readLines(page: mupdf.PDFPage, number: number, firstBlock: number, pictures?: Rect[]): Line[] {
  const lines: Line[] = []
  let block = firstBlock
  let line: Line
  let horizontal = true
  const text = page.toStructuredText(pictures ? 'preserve-whitespace,preserve-images' : 'preserve-whitespace')
  text.walk({
    onImageBlock: (box) => void pictures?.push(box),
    beginTextBlock: () => void block++,
    beginLine: (_box, _mode, direction) => {
      horizontal = Math.abs(direction[1]) < 0.01
      line = { page: number, block, chars: [], boxes: [], cores: [] }
      lines.push(line)
    },
    onChar: (char, origin, _font, size, quad) => {
      const xs = [quad[0], quad[2], quad[4], quad[6]]
      const ys = [quad[1], quad[3], quad[5], quad[7]]
      const all: Rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
      line.chars.push(char.length === 1 ? char : '\uFFFD') // one entry for each box
      line.boxes.push(horizontal ? [all[0], origin[1] - 0.82 * size, all[2], origin[1] + 0.25 * size] : all)
      line.cores.push(horizontal ? [all[0], origin[1] - 0.5 * size, all[2], origin[1] - 0.1 * size] : all)
    },
  })
  text.destroy()
  return lines
}

export function readDocument(doc: mupdf.PDFDocument): { pages: PageSize[]; tokens: Token[] } {
  const pages: PageSize[] = []
  const lines: Line[] = []
  const pictures: { page: number; box: Rect }[] = []
  for (let i = 0; i < doc.countPages(); i++) {
    const page = doc.loadPage(i)
    const [x0, y0, x1, y1] = page.getBounds()
    pages.push({ width: x1 - x0, height: y1 - y0 })
    const found: Rect[] = []
    lines.push(...readLines(page, i, lines.at(-1)?.block ?? 0, found))
    // A picture that fills the page is a scan. Tiny ones are lines and bullets.
    const size = ([a, b, c, d]: Rect) => (c - a) * (d - b)
    const useful = found.filter((box) => size(box) < 0.6 * size([x0, y0, x1, y1]) && Math.min(box[2] - box[0], box[3] - box[1]) > 8)
    pictures.push(...useful.slice(0, 50).map((box) => ({ page: i, box })))
    page.destroy()
  }
  const tokens = toTokens(lines)
  for (const { page, box } of pictures) tokens.push({ id: tokens.length, page, line: -1 - tokens.length, block: -1 - tokens.length, text: 'Picture', kind: 'picture', box })
  return { pages, tokens }
}

/** Draws a page, or a part of it, as a JPEG. */
export function renderPage(doc: mupdf.PDFDocument, number: number, scale: number, clip?: Rect): Uint8Array<ArrayBuffer> {
  const page = doc.loadPage(number)
  const [x0, y0, x1, y1] = clip ?? page.getBounds()
  const matrix = mupdf.Matrix.scale(scale, scale)
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [Math.floor(x0 * scale), Math.floor(y0 * scale), Math.ceil(x1 * scale), Math.ceil(y1 * scale)], false)
  pixmap.clear(255)
  const device = new mupdf.DrawDevice(matrix, pixmap)
  try {
    page.run(device, mupdf.Matrix.identity)
    device.close()
    return new Uint8Array(pixmap.asJPEG(85))
  } finally {
    device.destroy()
    pixmap.destroy()
    page.destroy()
  }
}

/** Removes what the page does not show but the file still tells: author, history, attachments, scripts, bookmarks, hidden descriptions. */
function removeHiddenData(doc: mupdf.PDFDocument) {
  const trailer = doc.getTrailer()
  trailer.delete('Info')
  const root = trailer.get('Root')
  for (const key of ['Metadata', 'PieceInfo', 'AcroForm', 'Outlines', 'StructTreeRoot', 'MarkInfo', 'OpenAction', 'AA', 'AF', 'Collection']) root.delete(key)
  const names = root.get('Names')
  if (names.isDictionary()) for (const key of ['EmbeddedFiles', 'JavaScript']) names.delete(key)
  for (let i = 1; i < doc.countObjects(); i++) {
    const object = doc.newIndirect(i).resolve()
    if (object.isDictionary() || object.isStream()) for (const key of ['Metadata', 'PieceInfo', 'LastModified', 'Thumb']) object.delete(key)
  }
}

function apply(page: mupdf.PDFPage, boxes: Rect[], ...options: [black: boolean, image: number, lines: number, text: number]) {
  if (!boxes.length) return
  for (const box of boxes) page.createAnnotation('Redact').setRect(box)
  page.applyRedactions(...options)
}

const overlaps = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
/** Without the edge, because the next letter starts exactly where the last one ends. */
const inner = ([x0, y0, x1, y1]: Rect): Rect => {
  const edge = Math.min(0.5, (x1 - x0) / 10)
  return [x0 + edge, y0, x1 - edge, y1]
}

/** Deletes everything under the marks and paints them black. Throws when a check of the new file still finds text there. */
export function redactPdf(bytes: Uint8Array, marks: Mark[], stamps: Stamp[] = []): Uint8Array<ArrayBuffer> {
  const doc = open(bytes)
  let result: Uint8Array<ArrayBuffer>
  try {
    for (const [number, onPage] of Map.groupBy(marks, (m) => m.page)) {
      const page = doc.loadPage(number)
      const drawn = onPage.filter((m) => !m.core).map((m) => m.box)
      const text = onPage.filter((m) => m.core)
      // A drawn box often covers a logo or signature. Its lines go completely, even when they reach outside the box.
      apply(page, drawn, true, REDACT_IMAGE_PIXELS, REDACT_LINE_ART_REMOVE_IF_TOUCHED, REDACT_TEXT_REMOVE)
      // Text goes by its thin core, so a close line above or below keeps its letters. Then the full box covers pictures and lines.
      apply(page, text.map((m) => inner(m.core!)), false, REDACT_IMAGE_NONE, REDACT_LINE_ART_NONE, REDACT_TEXT_REMOVE)
      apply(page, text.map((m) => m.box), true, REDACT_IMAGE_PIXELS, REDACT_LINE_ART_REMOVE_IF_COVERED, REDACT_TEXT_NONE)
      page.destroy()
    }
    removeHiddenData(doc)
    const buffer = doc.saveToBuffer('garbage=deduplicate,compress')
    result = new Uint8Array(buffer.asUint8Array())
    buffer.destroy()
  } finally {
    doc.destroy()
  }

  const copy = open(result)
  try {
    for (const [number, onPage] of Map.groupBy(marks, (m) => m.page)) {
      const page = copy.loadPage(number)
      const areas = onPage.map((m) => inner(m.core ?? m.box))
      for (const line of readLines(page, number, 0)) {
        line.cores.forEach((core, i) => {
          if (line.chars[i].trim() && areas.some((area) => overlaps(inner(core), area))) throw new Error(`Text is left under a box on page ${number + 1}.`)
        })
      }
      page.destroy()
    }
  } finally {
    copy.destroy()
  }
  return stamps.length ? stampPdf(result, stamps) : result
}

/** Makes a PDF with one page from a JPEG. */
export function jpegToPdf(jpeg: Uint8Array<ArrayBuffer>, width: number, height: number): Uint8Array<ArrayBuffer> {
  const doc = new mupdf.PDFDocument()
  const image = new mupdf.Image(jpeg)
  try {
    // As wide as an A4 page, so boxes and fingers have the usual size.
    const [w, h] = [595, (595 * height) / width]
    const page = doc.addPage([0, 0, w, h], 0, { XObject: { Photo: doc.addImage(image) } }, `q ${w} 0 0 ${h} 0 0 cm /Photo Do Q`)
    doc.insertPage(-1, page)
    const buffer = doc.saveToBuffer('compress')
    const result = new Uint8Array(buffer.asUint8Array())
    buffer.destroy()
    return result
  } finally {
    image.destroy()
    doc.destroy()
  }
}

/** Writes a half-transparent text over an area, for example "KOPIE" on an ID card. */
function stampPdf(bytes: Uint8Array, stamps: Stamp[]): Uint8Array<ArrayBuffer> {
  const doc = open(bytes)
  try {
    for (const { page: number, box: [x0, y0, x1, y1], text } of stamps) {
      const page = doc.loadPage(number)
      const rows = text.split('\n')
      const size = Math.min((y1 - y0) / 6, ...rows.map((row) => (x1 - x0) / (row.length * 0.62)))
      const height = size * 1.25 * rows.length
      const top = (y0 + y1 - height) / 2
      const note = page.createAnnotation('FreeText')
      note.setRect([x0, top, x1, top + height])
      note.setDefaultAppearance('Helv', size, [0.85, 0.1, 0.1])
      note.setQuadding(1)
      note.setBorderWidth(0)
      note.setContents(text)
      note.setOpacity(0.5)
      note.update()
      page.destroy()
    }
    doc.bake(true, true)
    const buffer = doc.saveToBuffer('garbage=deduplicate,compress')
    const result = new Uint8Array(buffer.asUint8Array())
    buffer.destroy()
    return result
  } finally {
    doc.destroy()
  }
}
