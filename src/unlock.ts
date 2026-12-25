import * as mupdf from 'mupdf'

export interface Unlocked {
  bytes: Uint8Array<ArrayBuffer>
  wasEncrypted: boolean
  /** The file had a digital signature, and the change made it invalid. */
  brokeSignature: boolean
}

/** Looks for a filled signature field. The type of a field can come from its parent. */
function hasSignature(fields: mupdf.PDFObject, parentType = '', depth = 0): boolean {
  if (depth > 32) return false // a broken file can point back to itself
  for (let i = 0; i < fields.length; i++) {
    const field = fields.get(i)
    const type = field.get('FT').isName() ? field.get('FT').asName() : parentType
    if (type === 'Sig' && !field.get('V').isNull()) return true
    if (hasSignature(field.get('Kids'), type, depth + 1)) return true
  }
  return false
}

/** Returns the PDF without encryption, or null when none of the passwords opens it. Throws when the file is not a readable PDF. */
export function unlockPdf(bytes: Uint8Array<ArrayBuffer>, passwords: string[]): Unlocked | null {
  // A failed step must still free the wasm memory, so everything is destroyed in finally.
  const doc = mupdf.PDFDocument.openDocument(bytes, 'application/pdf')
  try {
    // needsPassword() is false for files that only restrict printing or copying. Those need no password.
    if (doc.needsPassword() && !passwords.some((password) => doc.authenticatePassword(password))) return null
    const pdf = doc.asPDF()
    if (!pdf) throw new Error('Not a PDF file')
    // Nothing to remove. A new copy would only break a signature.
    if (pdf.getTrailer().get('Encrypt').isNull()) return { bytes, wasEncrypted: false, brokeSignature: false }
    const brokeSignature = hasSignature(pdf.getTrailer().get('Root', 'AcroForm', 'Fields'))
    const buffer = pdf.saveToBuffer('encrypt=none,garbage=deduplicate,compress')
    try {
      // A copy, because the view points into wasm memory.
      return { bytes: new Uint8Array(buffer.asUint8Array()), wasEncrypted: true, brokeSignature }
    } finally {
      buffer.destroy()
    }
  } finally {
    doc.destroy()
  }
}
