export const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export const isPhoto = (file: File) => file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name)

export const outputName = (name: string, change: 'unlocked' | 'redacted') => `${name.replace(/\.(pdf|jpe?g|png|webp|heic)$/i, '')}_${change}.pdf`

/** Adds a number to repeated names. A ZIP keeps only the last of two files with the same name. */
export function uniqueNames(names: string[]): string[] {
  const used = new Set<string>()
  return names.map((name) => {
    let unique = name
    for (let n = 2; used.has(unique.toLowerCase()); n++) unique = name.replace(/(\.[^.]*)?$/, ` (${n})$1`)
    used.add(unique.toLowerCase())
    return unique
  })
}

export function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Reads dropped files, and folders with everything inside them. Entries that cannot be read are counted, not thrown. */
export async function readDrop(data: DataTransfer): Promise<{ files: File[]; unreadable: number }> {
  // The browser empties the DataTransfer after the event, so take everything before the first await.
  const entries = Array.from(data.items ?? []).map((item) => item.webkitGetAsEntry?.()).filter((entry) => entry != null)
  if (!entries.some((entry) => entry.isDirectory)) return { files: Array.from(data.files), unreadable: 0 }

  const files: File[] = []
  let unreadable = 0
  async function read(entry: FileSystemEntry): Promise<void> {
    try {
      if (entry.isFile) {
        files.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)))
        return
      }
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      // readEntries returns at most 100 entries for each call.
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject))
        if (!batch.length) return
        for (const child of batch) await read(child)
      }
    } catch {
      unreadable++
    }
  }
  for (const entry of entries) await read(entry)
  return { files, unreadable }
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // Safari reads the blob after the click, so do not revoke the URL at once.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Opens the share sheet of the phone, which can also save to Files. Downloads where there is none. */
export async function share(blob: Blob, name: string) {
  const data = { files: [new File([blob], name, { type: blob.type })] }
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare?.(data)) return download(blob, name)
  try {
    await navigator.share(data)
  } catch (error) {
    if ((error as Error).name !== 'AbortError') download(blob, name) // the user closing the sheet is fine
  }
}
