import type { PdfFile } from './App'
import type { Redaction } from './redaction'

/** Raise this when the shape of PdfFile, Redaction or Token changes. Files in the old shape are then deleted. */
const VERSION = 1
interface Packed { bytes: ArrayBuffer; type: string }

// Bytes and not blobs, because Safari cannot store blobs in a private window.
const pack = async (blob?: Blob): Promise<Packed | undefined> => blob && { bytes: await blob.arrayBuffer(), type: blob.type }
const unpack = (packed?: Packed) => packed && new Blob([packed.bytes], { type: packed.type })

const settle = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

let database: Promise<IDBDatabase> | undefined
const open = () => database ??= new Promise((resolve, reject) => {
  const request = indexedDB.open('pdfunlocker', VERSION)
  request.onupgradeneeded = () => {
    const db = request.result
    for (const name of [...db.objectStoreNames]) db.deleteObjectStore(name)
    // The redaction is apart, so a tap does not write the whole PDF again.
    db.createObjectStore('files')
    db.createObjectStore('redactions')
  }
  request.onsuccess = () => {
    // Another tab with a newer version of the app may need to change the database.
    request.result.onversionchange = () => {
      request.result.close()
      database = undefined
    }
    resolve(request.result)
  }
  request.onerror = () => reject(request.error)
})

async function write(change: (files: IDBObjectStore, redactions: IDBObjectStore) => void) {
  const transaction = (await open()).transaction(['files', 'redactions'], 'readwrite')
  change(transaction.objectStore('files'), transaction.objectStore('redactions'))
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

async function store(before: PdfFile[], after: PdfFile[]) {
  const old = new Map(before.map((item) => [item.id, item]))
  const kept = new Set(after.map(({ id }) => id))
  const removed = before.filter(({ id }) => !kept.has(id))
  if (removed.length) await write((files, redactions) => removed.forEach(({ id }) => (files.delete(id), redactions.delete(id))))

  for (const { redaction, ...item } of after) {
    const last = old.get(item.id)
    if (!last || last.status !== item.status || last.message !== item.message || last.pdf !== item.pdf) {
      const [file, pdf] = await Promise.all([pack(item.file), pack(item.pdf)])
      await write((files) => files.put({ ...item, file, pdf }, item.id))
    }
    if (redaction && last?.redaction !== redaction) {
      const result = await pack(redaction.result)
      await write((_, redactions) => redactions.put({ ...redaction, result }, item.id))
    }
  }
}

let queue: Promise<unknown> = Promise.resolve()
/** Writes only what changed. One after another, so an older version never replaces a newer one. */
export function save(before: PdfFile[], after: PdfFile[]): Promise<void> {
  const saving = queue.then(() => store(before, after))
  queue = saving.catch(() => {})
  return saving
}

export async function load(): Promise<PdfFile[]> {
  const transaction = (await open()).transaction(['files', 'redactions'])
  const [files, redactions] = [transaction.objectStore('files'), transaction.objectStore('redactions')]
  const [items, ids, works] = await Promise.all([settle(files.getAll()), settle(redactions.getAllKeys()), settle(redactions.getAll())])
  const byId = new Map(ids.map((id, i) => [id, works[i]]))
  // Another tab can have removed the file while this one still wrote its redaction.
  const orphans = ids.filter((id) => !items.some((item) => item.id === id))
  if (orphans.length) await write((_, redactions) => orphans.forEach((id) => redactions.delete(id)))
  return items.sort((a, b) => a.added - b.added).map((item): PdfFile => {
    const redaction: (Omit<Redaction, 'result'> & { result?: Packed }) | undefined = byId.get(item.id)
    return {
      ...item,
      file: item.file && new File([item.file.bytes], item.name, { type: item.file.type }),
      pdf: unpack(item.pdf),
      redaction: redaction && { ...redaction, result: unpack(redaction.result) },
    }
  })
}
