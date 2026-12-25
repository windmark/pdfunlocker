import { useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Download, Lock, Plus, Unlock, Upload } from 'lucide-react'
import { download, isPdf, readDrop, uniqueNames, unlockedName } from './files'
import { FileRow } from './FileRow'
import { PasswordForm } from './PasswordForm'
import { useUnlocker } from './useUnlocker'

export interface PdfFile {
  id: string
  file: File
  status: 'processing' | 'unlocked' | 'needs-password' | 'error'
  message?: string
  pdf?: Blob
  brokeSignature?: boolean
}

export function App() {
  const [items, setItems] = useState<PdfFile[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [samePassword, setSamePassword] = useState(true)
  const [notice, setNotice] = useState('')
  /** Passwords that worked, to try on the next files. Never stored outside this page. */
  const known = useRef(new Set<string>())
  const unlock = useUnlocker()

  const update = (id: string, change: Partial<PdfFile>) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...change } : item)))

  /** One file at a time, so a large folder is not in memory all at once. */
  async function process(batch: PdfFile[], password?: string) {
    for (const { id, file } of batch) {
      const result = await unlock(file, password ? [password] : [...known.current])
      if (password && result.status === 'unlocked') known.current.add(password)
      update(id, result.status === 'needs-password' && password ? { ...result, message: 'Incorrect password' } : result)
    }
  }

  function add(files: File[], unreadable = 0) {
    const added = files.filter(isPdf).map((file): PdfFile => ({ id: crypto.randomUUID(), file, status: 'processing' }))
    if (unreadable) setNotice(`${unreadable} ${unreadable === 1 ? 'item' : 'items'} could not be read.`)
    else setNotice(added.length ? '' : 'No PDF files found.')
    setItems((prev) => [...prev, ...added])
    process(added)
  }

  function onSelect(e: ChangeEvent<HTMLInputElement>) {
    add(Array.from(e.target.files ?? []))
    e.target.value = '' // so the same file can be selected again
  }

  async function onDrop(e: DragEvent) {
    e.preventDefault()
    setIsDragging(false)
    const { files, unreadable } = await readDrop(e.dataTransfer)
    add(files, unreadable)
  }

  const unlocked = items.flatMap(({ file, pdf }) => (pdf ? [{ name: unlockedName(file.name), pdf }] : []))
  const locked = items.filter((item) => item.status === 'needs-password')
  const done = items.filter((item) => item.status !== 'processing').length
  const isProcessing = done < items.length
  const shared = samePassword || locked.length === 1

  function downloadAll() {
    // Browsers drop downloads that start at the same moment.
    unlocked.forEach(({ name, pdf }, i) => setTimeout(() => download(pdf, name), i * 150))
  }

  async function downloadZip() {
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    const names = uniqueNames(unlocked.map(({ name }) => name))
    unlocked.forEach(({ pdf }, i) => zip.file(names[i], pdf))
    download(await zip.generateAsync({ type: 'blob' }), 'unlocked_pdfs.zip')
  }

  return (
    // The whole page takes drops. A PDF dropped next to a small target would replace the page and lose the list.
    <div
      onDragOver={(e) => (e.preventDefault(), setIsDragging(true))}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setIsDragging(false)}
      onDrop={onDrop}
      className="min-h-dvh flex flex-col items-center justify-center p-6"
    >
      <main className="w-full max-w-lg animate-fade-in">
        <header className="text-center mb-10">
          <div className="inline-flex p-4 rounded-2xl bg-secondary mb-6">
            {unlocked.length ? <Unlock className="w-8 h-8 text-primary" /> : <Lock className="w-8 h-8 text-muted-foreground" />}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight mb-2">PDF Unlocker</h1>
          <p className="text-muted-foreground">Remove password protection from PDFs</p>
        </header>

        {!items.length ? (
          <label
            className={`file-label flex flex-col items-center text-center p-12 rounded-2xl border-2 border-dashed cursor-pointer transition-all ${
              isDragging ? 'border-primary bg-primary/5 scale-[1.02]' : 'border-border hover:border-muted-foreground hover:bg-secondary/50'
            }`}
          >
            <input type="file" accept=".pdf,application/pdf" multiple onChange={onSelect} className="sr-only" />
            <Upload className={`w-10 h-10 mb-4 ${isDragging ? 'text-primary' : 'text-muted-foreground'}`} />
            <span className="font-medium mb-1">Drop your PDFs here</span>
            <span className="text-sm text-muted-foreground">or click to browse • files and folders supported</span>
          </label>
        ) : (
          <div className="space-y-4">
            {isProcessing && (
              <div className="space-y-2 text-sm text-muted-foreground">
                <div className="flex justify-between">
                  <span>Processing files…</span>
                  <span>{done} / {items.length}</span>
                </div>
                <progress value={done} max={items.length} aria-label="Processed files" className="block w-full h-2 accent-primary" />
              </div>
            )}

            <ul className={`space-y-2 max-h-[50dvh] overflow-y-auto rounded-xl ${isDragging ? 'outline-2 outline-dashed outline-primary' : ''}`}>
              {items.map((item) => (
                <FileRow
                  key={item.id}
                  item={item}
                  onPassword={shared ? undefined : (password) => process([item], password)}
                  onDownload={() => item.pdf && download(item.pdf, unlockedName(item.file.name))}
                />
              ))}
            </ul>

            {locked.length > 0 && (
              <section className="rounded-xl bg-secondary p-4 space-y-3 text-muted-foreground">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-sm">{locked.length === 1 ? '1 file requires a password' : `${locked.length} files require a password`}</h2>
                  {locked.length > 1 && (
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      Same for all
                      <input type="checkbox" checked={samePassword} onChange={(e) => setSamePassword(e.target.checked)} className="w-4 h-4 accent-primary" />
                    </label>
                  )}
                </div>
                {shared && (
                  <PasswordForm
                    label={locked.length === 1 ? `Password for ${locked[0].file.name}` : 'Password for all files'}
                    error={locked.find((item) => item.message)?.message}
                    onSubmit={(password) => process(locked, password)}
                  />
                )}
                <p className="text-xs">You need to know the password. This app does not guess or crack it.</p>
              </section>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="file-label button-secondary">
                <input type="file" accept=".pdf,application/pdf" multiple onChange={onSelect} className="sr-only" />
                <Plus className="w-4 h-4" />
                Add more
              </label>
              {unlocked.length > 1 && !isProcessing && (
                <div className="flex gap-px">
                  <button onClick={downloadAll} className="button-primary rounded-l-xl">
                    <Download className="w-4 h-4" />
                    Download all ({unlocked.length})
                  </button>
                  <button onClick={downloadZip} aria-label="Download all as ZIP" className="button-primary rounded-r-xl">ZIP</button>
                </div>
              )}
            </div>

            <button onClick={() => (setItems([]), setNotice(''), known.current.clear())} className="button-secondary w-full bg-transparent">Clear all</button>
          </div>
        )}

        <p role="status" className="mt-4 text-center text-sm text-destructive empty:hidden">{notice}</p>

        <footer className="mt-12 text-center text-xs text-muted-foreground">
          Your files never leave your browser •{' '}
          <a href="https://github.com/windmark/pdfunlocker" className="underline hover:text-foreground">Source on GitHub</a>
        </footer>
      </main>
    </div>
  )
}
