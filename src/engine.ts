import { open, readDocument, redactPdf, renderPage, type Mark } from './redact'
import type { Rect } from './details'
import { unlockPdf } from './unlock'

const toPdf = (bytes: Uint8Array<ArrayBuffer>) => new Blob([bytes], { type: 'application/pdf' })
const toBytes = async (file: Blob) => new Uint8Array(await file.arrayBuffer())

/** The last document stays open, because the pages of one document are drawn one after another. */
let last: { key: string; doc: ReturnType<typeof open> } | undefined
async function document(key: string, pdf: Blob) {
  if (last?.key === key) return last.doc
  close()
  last = { key, doc: open(await toBytes(pdf)) }
  return last.doc
}
function close() {
  last?.doc.destroy()
  last = undefined
}

export const engine = {
  async unlock(file: File, passwords: string[]) {
    const unlocked = unlockPdf(await toBytes(file), passwords)
    return unlocked && { pdf: toPdf(unlocked.bytes), wasEncrypted: unlocked.wasEncrypted, brokeSignature: unlocked.brokeSignature }
  },
  async read(key: string, pdf: Blob) {
    return readDocument(await document(key, pdf))
  },
  async render(key: string, pdf: Blob, page: number, scale: number, clip?: Rect) {
    return new Blob([renderPage(await document(key, pdf), page, scale, clip)], { type: 'image/jpeg' })
  },
  async redact(pdf: Blob, marks: Mark[]) {
    close() // free the memory first
    return toPdf(redactPdf(await toBytes(pdf), marks))
  },
}
