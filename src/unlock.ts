import * as mupdf from 'mupdf'

/** Returns the PDF without encryption, or null when none of the passwords opens it. Throws when the file is not a readable PDF. */
export function unlockPdf(bytes: Uint8Array, passwords: string[]): Uint8Array<ArrayBuffer> | null {
  // A failed step must still free the wasm memory, so everything is destroyed in finally.
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf')
  try {
    // needsPassword() is false for files that only restrict printing or copying. Those need no password.
    if (doc.needsPassword() && !passwords.some((password) => doc.authenticatePassword(password))) return null
    const pdf = doc.asPDF()
    if (!pdf) throw new Error('Not a PDF file')
    const buffer = pdf.saveToBuffer('encrypt=none,garbage=deduplicate,compress')
    try {
      return new Uint8Array(buffer.asUint8Array()) // a copy, because the view points into wasm memory
    } finally {
      buffer.destroy()
    }
  } finally {
    doc.destroy()
  }
}
