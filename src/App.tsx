import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Download, Lock, Plus, Unlock, Upload } from 'lucide-react'
import { download, isPdf, isPhoto, outputName, readDrop, uniqueNames } from './files'
import { FileRow } from './FileRow'
import { PasswordForm } from './PasswordForm'
import { Redactor } from './Redactor'
import { isChanged, isDraft, type Redaction } from './redaction'
import { load, save } from './storage'
import { useEngine } from './useEngine'

export interface PdfFile {
  id: string
  name: string
  size: number
  /** The time, for the order of the list. */
  added: number
  /** The original. Not needed any more when the file is open. */
  file?: File
  status: 'processing' | 'unlocked' | 'needs-password' | 'error'
  message?: string
  pdf?: Blob
  wasEncrypted?: boolean
  brokeSignature?: boolean
  redaction?: Redaction
}

type Mode = 'unlock' | 'redact'

/** The browser keeps this for a reload. */
interface View { mode?: Mode; openId?: string }
const view = (): View => history.state ?? {}

const resultOf = ({ name, pdf, redaction }: PdfFile) =>
  redaction?.result ? { name: outputName(name, 'redacted'), pdf: redaction.result } : { name: outputName(name, 'unlocked'), pdf: pdf! }

/** An unfinished file has no download, so nobody shares it by accident. */
export const canSave = ({ status, redaction }: PdfFile, redacting: boolean) =>
  status === 'unlocked' && (redacting ? !!redaction?.result : !isDraft(redaction))

export function App() {
  const [items, setItems] = useState<PdfFile[]>([])
  const [isDragging, setIsDragging] = useState(false)
  const [samePassword, setSamePassword] = useState(true)
  const [notice, setNotice] = useState('')
  /** Passwords that worked, to try on the next files. Never stored outside this page. */
  const known = useRef(new Set<string>())
  const engine = useEngine()
  const [mode, setMode] = useState<Mode>(view().mode ?? 'unlock')
  const [openId, setOpenId] = useState(view().openId)
  const [confirmClear, setConfirmClear] = useState(false)

  // Swiping back must return to the list. Without an own history entry it would leave the page and lose everything.
  useEffect(() => {
    const show = () => setOpenId(view().openId)
    window.addEventListener('popstate', show)
    return () => window.removeEventListener('popstate', show)
  }, [])
  function changeMode(mode: Mode) {
    history.replaceState({ ...view(), mode }, '')
    setMode(mode)
  }
  function openFile(id: string) {
    setConfirmClear(false)
    history.pushState({ mode, openId: id }, '')
    setOpenId(id)
  }

  const update = useCallback((id: string, change: Partial<PdfFile>) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...change } : item))), [])
  const setRedaction = useCallback((redaction: Redaction) => openId && update(openId, { redaction }), [openId, update])

  const redacting = mode === 'redact'
  const accept = redacting ? '.pdf,application/pdf,image/*' : '.pdf,application/pdf'

  /** One file at a time, so a large folder is not in memory all at once. */
  async function process(batch: PdfFile[], password?: string) {
    const only = items.length + (password ? 0 : batch.length) === 1
    for (const { id, file } of batch) {
      if (!file) continue
      try {
        if (isPhoto(file)) {
          update(id, { status: 'unlocked', pdf: await engine.fromPhoto(file), file: undefined })
          if (only) openFile(id)
          continue
        }
        const unlocked = await engine.unlock(file, password ? [password] : [...known.current])
        if (!unlocked) update(id, { status: 'needs-password', message: password && 'Incorrect password' })
        else {
          if (password) known.current.add(password)
          update(id, { ...unlocked, status: 'unlocked', message: undefined, file: undefined })
          if (only && mode === 'redact') openFile(id)
        }
      } catch (error) {
        update(id, { status: 'error', file: undefined, message: `Could not be read: ${(error as Error).message}` })
      }
    }
  }

  const stored = useRef<PdfFile[]>([])
  useEffect(() => {
    let current = true
    load().then((saved) => {
      if (!current) return
      stored.current = [...saved, ...stored.current]
      setItems((prev) => [...saved, ...prev])
      process(saved.filter(({ status }) => status === 'processing'))
    }, () => {}) // without storage the app still works, and saving tells the user
    return () => {
      current = false
    }
    // once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const before = stored.current
    if (before === items) return
    stored.current = items
    save(before, items).catch(() => setNotice('Your browser could not store the files. They will be lost when you reload.'))
  }, [items])

  function add(files: File[], unreadable = 0) {
    const added = files.filter((file) => isPdf(file) || (redacting && isPhoto(file))).map((file, i): PdfFile => ({ id: crypto.randomUUID(), name: file.name, size: file.size, added: Date.now() + i / 1000, file, status: 'processing' }))
    if (unreadable) setNotice(`${unreadable} ${unreadable === 1 ? 'item' : 'items'} could not be read.`)
    else setNotice(added.length ? '' : redacting ? 'No PDF files or photos found.' : 'No PDF files found.')
    setItems((prev) => [...prev, ...added])
    setConfirmClear(false)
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

  function remove(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id))
    setNotice('')
    setConfirmClear(false)
    if (items.length === 1) known.current.clear()
  }

  function clear() {
    if (!confirmClear && items.some((item) => isChanged(item.redaction))) return setConfirmClear(true)
    setItems([])
    setNotice('')
    setConfirmClear(false)
    known.current.clear()
  }

  const ready = items.filter((item) => canSave(item, redacting)).map(resultOf)
  const locked = items.filter((item) => item.status === 'needs-password')
  const done = items.filter((item) => item.status !== 'processing').length
  const isProcessing = done < items.length
  const shared = samePassword || locked.length === 1

  function downloadAll() {
    // Browsers drop downloads that start at the same moment.
    ready.forEach(({ name, pdf }, i) => setTimeout(() => download(pdf, name), i * 150))
  }

  async function downloadZip() {
    const { default: JSZip } = await import('jszip')
    const zip = new JSZip()
    const names = uniqueNames(ready.map(({ name }) => name))
    ready.forEach(({ pdf }, i) => zip.file(names[i], pdf))
    download(await zip.generateAsync({ type: 'blob' }), 'pdfs.zip')
  }

  const open = items.find((item) => item.id === openId)
  if (open?.pdf) {
    const next = items.find((item) => item.id !== openId && item.status === 'unlocked' && !item.redaction?.result)
    return (
      <Redactor
        key={open.id}
        id={open.id}
        name={open.name}
        outputName={outputName(open.name, 'redacted')}
        pdf={open.pdf}
        redaction={open.redaction}
        engine={engine}
        onChange={setRedaction}
        onBack={() => history.back()}
        onNext={next && (() => {
          history.replaceState({ ...view(), openId: next.id }, '')
          setOpenId(next.id)
        })}
      />
    )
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
        <header className="text-center mb-8">
          <div className="inline-flex p-4 rounded-2xl bg-secondary mb-6">
            {ready.length ? <Unlock className="w-8 h-8 text-primary" /> : <Lock className="w-8 h-8 text-muted-foreground" />}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight mb-2">PDF Unlocker</h1>
          <p className="text-muted-foreground">{redacting ? 'Black out private details in PDFs and photos' : 'Remove password protection from PDFs'}</p>
          <div className="inline-flex mt-5 p-0.5 rounded-xl bg-secondary">
            {([['unlock', 'Unlock'], ['redact', 'Redact']] as const).map(([value, label]) => (
              <button
                key={value}
                onClick={() => changeMode(value)}
                aria-pressed={mode === value}
                className={`min-h-10 px-4 rounded-[10px] text-sm font-medium cursor-pointer ${mode === value ? 'bg-border' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        {!items.length ? (
          <label
            className={`file-label flex flex-col items-center text-center p-12 rounded-2xl border-2 border-dashed cursor-pointer transition-all ${
              isDragging ? 'border-primary bg-primary/5 scale-[1.02]' : 'border-border hover:border-muted-foreground hover:bg-secondary/50'
            }`}
          >
            <input type="file" accept={accept} multiple onChange={onSelect} className="sr-only" />
            <Upload className={`w-10 h-10 mb-4 ${isDragging ? 'text-primary' : 'text-muted-foreground'}`} />
            <span className="font-medium mb-1">Drop your {redacting ? 'PDFs or photos' : 'PDFs'} here</span>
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
                  redacting={redacting}
                  onRedact={() => openFile(item.id)}
                  onRemove={() => remove(item.id)}
                  onDownload={() => {
                    const { name, pdf } = resultOf(item)
                    download(pdf, name)
                  }}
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
                    label={locked.length === 1 ? `Password for ${locked[0].name}` : 'Password for all files'}
                    error={locked.find((item) => item.message)?.message}
                    onSubmit={(password) => process(locked, password)}
                  />
                )}
                <p className="text-xs">You need to know the password. This app does not guess or crack it.</p>
              </section>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="file-label button-secondary">
                <input type="file" accept={accept} multiple onChange={onSelect} className="sr-only" />
                <Plus className="w-4 h-4" />
                Add more
              </label>
              {ready.length > 1 && !isProcessing && (
                <div className="flex gap-px">
                  <button onClick={downloadAll} className="button-primary rounded-l-xl">
                    <Download className="w-4 h-4" />
                    Download all ({ready.length})
                  </button>
                  <button onClick={downloadZip} aria-label="Download all as ZIP" className="button-primary rounded-r-xl">ZIP</button>
                </div>
              )}
            </div>

            <button onClick={clear} className="button-secondary w-full bg-transparent">{confirmClear ? 'Clear all and lose your changes?' : 'Clear all'}</button>
          </div>
        )}

        <p role="status" className="mt-4 text-center text-sm text-destructive empty:hidden">{notice}</p>

        <footer className="mt-12 text-center text-xs text-muted-foreground">
          {items.length ? 'Your files stay in this browser until you remove them' : 'Your files never leave your browser'} •{' '}
          <a href="https://github.com/windmark/pdfunlocker" className="underline hover:text-foreground">Source on GitHub</a>
        </footer>
      </main>
    </div>
  )
}
