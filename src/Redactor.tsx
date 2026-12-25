import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, FileText, Loader2, TriangleAlert, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { find, KINDS, sameShape, sameText, shape, type Kind, type Rect, type Token } from './details'
import { detect, DOCUMENTS } from './documents'
import { isText, preset, type DocumentType, type Reading, type UseCase } from './fields'
import { share } from './files'
import { idCard, isReplaced, placeCard, stampsFor, type Side } from './idcard'
import { Page, place, tokenAt } from './Page'
import { change, undo, type Redaction } from './redaction'
import type { Engine } from './useEngine'
import { ZoomArea } from './ZoomArea'

interface Props {
  /** Different for each file. */
  id: string
  name: string
  outputName: string
  pdf: Blob
  redaction?: Redaction
  engine: Engine
  onChange: (redaction: Redaction) => void
  onBack: () => void
  /** Opens the next file that is not finished. */
  onNext?: () => void
}

type Step =
  | { name: 'overview' | 'find' | 'draw' | 'types' | 'done' }
  | { name: 'tap'; id: number }
  | { name: 'document'; type: DocumentType; useCase?: UseCase }
  | { name: 'card'; useCase: UseCase; side: Side }
  | { name: 'check'; queue: number[]; index: number }
type Scope = 'item' | 'line' | 'block'

const TITLES: Record<Step['name'], string> = { overview: 'Redact', tap: 'Redact this text', find: 'Find text', draw: 'Draw a box', types: 'Document type', document: 'Redact', card: 'Frame the card', check: 'Check', done: 'Done' }
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function Redactor({ id, name, outputName, pdf, redaction, engine, onChange, onBack, onNext }: Props) {
  const [step, setStep] = useState<Step>({ name: redaction?.result ? 'done' : 'overview' })
  const [scope, setScope] = useState<Scope>('item')
  const [same, setSame] = useState(true)
  const [similar, setSimilar] = useState(false)
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (redaction) return
    let current = true
    engine.read(id, pdf).then(({ pages, tokens }) => {
      if (current) onChange({ pages, tokens, hidden: [], past: [] })
    }, (e: Error) => current && setError(`Could not be read: ${e.message}`))
    return () => {
      current = false
    }
  }, [redaction, engine, id, pdf, onChange])

  const tokensOnly = redaction?.tokens
  const detected = useMemo(() => tokensOnly && detect(tokensOnly), [tokensOnly])
  const picked = step.name === 'document' ? step.type : undefined
  /** The user can pick a type that the app did not recognise. */
  const reading = useMemo(() => picked && (picked === detected?.type ? detected.reading : tokensOnly && picked.read(tokensOnly, true)), [picked, detected, tokensOnly])

  // The last step shows the finished copy itself, not a preview of it.
  const result = step.name === 'done' ? redaction?.result : undefined
  const render = useCallback((page: number, scale: number) => engine.render(result ? `${id} result` : id, result ?? pdf, page, scale), [engine, id, pdf, result])

  const header = (
    <header className="flex items-center justify-between border-b border-border px-1">
      <button onClick={onBack} aria-label="Back to the files" className="icon-button"><ChevronLeft className="w-6 h-6" /></button>
      <div className="min-w-0 text-center">
        <h1 className="text-sm font-semibold">{picked?.name ?? TITLES[step.name]}</h1>
        <p className="text-xs text-muted-foreground truncate">{name}</p>
      </div>
      <div className="flex">
        <button onClick={() => setZoom(zoom > 1 ? 1 : 2.5)} aria-label={zoom > 1 ? 'Show the full width' : 'Zoom in'} className="icon-button">
          {zoom > 1 ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
        </button>
        <button
          onClick={() => {
            onChange(undo(redaction!))
            setStep({ name: 'overview' })
          }}
          disabled={!redaction?.past.length || busy}
          aria-label="Undo"
          className="icon-button"
        >
          <Undo2 className="w-5 h-5" />
        </button>
      </div>
    </header>
  )
  const frame = 'fixed inset-0 z-10 flex flex-col bg-background pt-[env(safe-area-inset-top)]'
  if (!redaction) {
    return (
      <div className={frame}>
        {header}
        <p role="status" className="m-auto p-6 flex items-center gap-2 text-sm text-muted-foreground">
          {error || <><Loader2 className="w-5 h-5 animate-spin" aria-hidden /> Looking for private details…</>}
        </p>
      </div>
    )
  }

  const { tokens, hidden, pages } = redaction
  const isHidden = new Set(hidden)
  const current = step.name === 'tap' ? tokens[step.id] : step.name === 'check' ? tokens[step.queue[step.index]] : undefined

  const equal = current ? sameText(tokens, current) : []
  const alike = current ? sameShape(tokens, current) : []
  function selection(): Token[] {
    if (step.name === 'find') return find(tokens, query)
    if (!current) return []
    if (step.name === 'check') return [current]
    if (scope === 'line') return tokens.filter((t) => t.line === current.line)
    if (scope === 'block') return tokens.filter((t) => t.block === current.block)
    return tokens.filter((t) => t === current || (same && equal.includes(t)) || (similar && alike.includes(t)))
  }
  const selected = selection()
  const isSelected = new Set(selected.map((t) => t.id))
  const allHidden = selected.length > 0 && selected.every((t) => isHidden.has(t.id))

  function tap(token: Token) {
    setScope('item')
    setSame(true)
    setSimilar(false)
    setStep({ name: 'tap', id: token.id })
  }
  function hide(ids: number[], on: boolean) {
    onChange(change(redaction!, on ? [...hidden, ...ids] : hidden.filter((h) => !ids.includes(h))))
  }
  function applySelection() {
    hide(selected.map((t) => t.id), !allHidden)
    setStep({ name: 'overview' })
  }
  function addBox(page: number, box: Rect) {
    // Not part of a line or block, so negative numbers that no text has.
    const token: Token = { id: tokens.length, page, line: -1 - tokens.length, block: -1 - tokens.length, text: 'Drawn box', kind: 'drawn', box }
    onChange(change(redaction!, [...hidden, token.id], [...tokens, token]))
    setStep({ name: 'overview' })
  }
  function pickUseCase(type: DocumentType, reading: Reading, useCase: UseCase) {
    if (type === idCard && !Object.keys(reading.fields).length) return setStep({ name: 'card', useCase, side: 'front' })
    onChange(change(redaction!, preset(reading, hidden, useCase.redact)))
    setStep({ name: 'document', type, useCase })
  }
  function frameCard(page: number, box: Rect) {
    if (step.name !== 'card') return
    const parts = placeCard(tokens.length, page, box, step.side)
    const all = [...tokens, ...parts]
    onChange(change(redaction!, [...hidden.filter((h) => !isReplaced(tokens[h], all)), ...parts.filter((t) => step.useCase.redact.includes(t.part!.field)).map((t) => t.id)], all))
    setStep({ name: 'document', type: idCard, useCase: step.useCase })
  }
  function onTap(token: Token) {
    const group = step.name === 'document' && reading?.groups?.find((ids) => ids.includes(token.id))
    if (group) hide(group, !group.every((id) => isHidden.has(id)))
    else tap(token)
  }
  async function finish(next: Redaction) {
    if (!next.hidden.length) {
      onChange(next)
      return setStep({ name: 'overview' })
    }
    setBusy(true)
    setError('')
    try {
      onChange({ ...next, result: await engine.redact(pdf, next.hidden.map((h) => next.tokens[h]), stampsFor(next.tokens, next.hidden, next.purpose)) })
      setStep({ name: 'done' })
    } catch (e) {
      onChange(next)
      setStep({ name: 'overview' })
      setError(`No copy was made: ${(e as Error).message}`)
    }
    setBusy(false)
  }
  function decide(keep: boolean) {
    if (step.name !== 'check') return
    const next = keep ? change(redaction!, hidden.filter((h) => h !== current!.id)) : redaction!
    if (step.index + 1 < step.queue.length) {
      if (keep) onChange(next)
      setStep({ ...step, index: step.index + 1 })
    } else finish(next)
  }

  const kinds = (Object.keys(KINDS) as Kind[]).map((kind) => ({ kind, ids: tokens.filter((t) => t.kind === kind && !t.part).map((t) => t.id) })).filter(({ ids }) => ids.length)
  const hasText = tokens.some(isText)
  const framed = new Set(tokens.filter((t) => t.part && isHidden.has(t.id)).map((t) => t.part!.card)).size
  const applyButton = (
    <div className="grid grid-cols-2 gap-2">
      <button onClick={() => setStep({ name: 'overview' })} className="sheet-button">Cancel</button>
      <button onClick={applySelection} disabled={!selected.length} className="sheet-button-primary">{allHidden ? 'Keep visible' : `Redact ${selected.length}`}</button>
    </div>
  )

  return (
    <div className={frame}>
      {header}
      <ZoomArea zoom={zoom} onZoom={setZoom} target={current && `${step.name} ${current.id}`}>
        {pages.map((size, number) => (
          <Page
            key={number}
            number={number}
            size={size}
            zoom={zoom}
            render={render}
            drawing={step.name === 'draw' || step.name === 'card'}
            onDraw={(box) => (step.name === 'card' ? frameCard : addBox)(number, box)}
            onTap={busy ? undefined : (x, y, unitsPerPixel) => {
              const token = tokenAt(tokens.filter((t) => t.page === number && (t.kind !== 'drawn' || isHidden.has(t.id))), x, y, 16 * unitsPerPixel)
              if (token) onTap(token)
            }}
          >
            {!result && tokens.filter((t) => t.page === number && (isHidden.has(t.id) || isSelected.has(t.id) || (t.kind && t.kind !== 'drawn'))).map((t) => (
              <button
                key={t.id}
                onClick={(e) => {
                  if (step.name === 'draw' || step.name === 'card') return
                  // A tap has a position, and the page finds the closest text itself. The keyboard has none.
                  if (e.detail > 0) return
                  e.stopPropagation()
                  onTap(t)
                }}
                data-current={t === current || undefined}
                aria-label={`${KINDS[t.kind!] ?? 'Text'}: ${t.text}`}
                aria-pressed={isHidden.has(t.id)}
                style={place(t.box, size)}
                className={`absolute rounded-[1px] cursor-pointer ${
                  isSelected.has(t.id) ? 'bg-primary/35 outline-2 outline-[#c8431f]' : isHidden.has(t.id) ? 'bg-black' : 'outline-1 outline-[#c8431f]'
                }`}
              />
            ))}
          </Page>
        ))}
      </ZoomArea>

      <section aria-live="polite" className="max-h-[60dvh] overflow-y-auto rounded-t-2xl bg-secondary px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-lg space-y-3">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {busy ? (
            <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" aria-hidden /> Making the copy…</p>
          ) : step.name === 'overview' ? (
            <>
              <div>
                <h2 className="text-lg font-semibold">{hidden.length ? `${count(hidden.length, 'detail')} will be redacted` : 'Nothing redacted yet'}</h2>
                <p className="text-sm text-muted-foreground">
                  {hasText ? 'Tap a type below, or tap any text on the page.' : 'This file has no text to select, so it is probably a scan. Draw boxes instead.'}
                </p>
              </div>
                <button onClick={() => setStep(detected ? { name: 'document', type: detected.type } : hasText ? { name: 'types' } : { name: 'document', type: idCard })} className={`w-full min-h-12 px-3.5 flex items-center gap-3 rounded-xl border text-left text-sm cursor-pointer ${detected ? 'border-primary' : 'border-muted-foreground/60'}`}>
                  <FileText className={`w-5 h-5 shrink-0 ${detected ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden />
                  <span className="flex-1">
                    <span className="font-medium">{detected?.type.name ?? (hasText ? 'Use a template' : idCard.name)}</span>{' '}
                    <span className="text-muted-foreground">– {detected ? 'pick who gets it' : hasText ? 'invoice, bank statement…' : 'place all boxes at once'}</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden />
                </button>
              <div className="flex flex-wrap gap-2">
                {kinds.map(({ kind, ids }) => <Toggle key={kind} label={`${KINDS[kind]} ${ids.length}`} ids={ids} isHidden={isHidden} onToggle={hide} />)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => {
                    setQuery('')
                    setStep({ name: 'find' })
                  }}
                  className="sheet-button"
                >
                  Find text
                </button>
                <button onClick={() => setStep({ name: 'draw' })} className="sheet-button">Draw box</button>
                <button onClick={() => setStep({ name: 'check', queue: hidden, index: 0 })} disabled={!hidden.length} className="sheet-button-primary">Check {hidden.length}</button>
              </div>
            </>
          ) : step.name === 'document' && reading ? (
            <DocumentSheet
              type={step.type}
              reading={reading}
              useCase={step.useCase}
              isHidden={isHidden}
              onPick={(useCase) => pickUseCase(step.type, reading, useCase)}
              onToggle={hide}
              onOther={() => setStep(step.useCase ? { name: 'document', type: step.type } : { name: 'overview' })}
              onType={hasText ? () => setStep({ name: 'types' }) : undefined}
              onDone={() => setStep({ name: 'overview' })}
            >
              {step.type === idCard && step.useCase && (
                <>
                  <label className="block space-y-1.5 text-sm text-muted-foreground">
                    <span>Who is the copy for? Printed over the card with “KOPIE” and the date.</span>
                    <input
                      value={redaction.purpose ?? ''}
                      onChange={(e) => onChange({ ...redaction, purpose: e.target.value, result: undefined })}
                      placeholder="für Hotel Adler"
                      maxLength={60}
                      autoComplete="off"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border text-base text-foreground"
                    />
                  </label>
                  <button onClick={() => setStep({ name: 'card', useCase: step.useCase!, side: framed % 2 ? 'back' : 'front' })} className="sheet-button w-full">Frame the other side, or frame again</button>
                </>
              )}
            </DocumentSheet>
          ) : step.name === 'types' ? (
            <>
              <h2 className="text-lg font-semibold">What is this document?</h2>
              <ul className="space-y-2">
                {DOCUMENTS.map((type) => (
                  <li key={type.id}>
                    <button onClick={() => setStep({ name: 'document', type })} className={ROW}>{type.name}<ChevronRight className="w-4 h-4 text-muted-foreground" aria-hidden /></button>
                  </li>
                ))}
              </ul>
              <button onClick={() => setStep({ name: 'overview' })} className="sheet-button w-full">Cancel</button>
            </>
          ) : step.name === 'card' ? (
            <>
              <Segments options={[['front', 'Front'], ['back', 'Back']]} value={step.side} onChange={(side) => setStep({ ...step, side })} />
              <p className="text-sm text-muted-foreground">Drag from the top left to the bottom right corner of the card. The card must be upright. The boxes follow from your frame.</p>
              <button onClick={() => setStep({ name: 'overview' })} className="sheet-button w-full">Cancel</button>
            </>
          ) : step.name === 'tap' ? (
            <>
              <div>
                <p className="text-sm text-muted-foreground">{KINDS[current!.kind!] ?? 'Text'}</p>
                <h2 className="text-lg font-semibold truncate">{scope === 'item' ? current!.text : selected.map((t) => t.text).join(' ')}</h2>
              </div>
              {current!.core && (
                <Segments options={[['item', current!.kind ? 'This' : 'Word'], ['line', 'Line'], ['block', 'Block']]} value={scope} onChange={setScope} />
              )}
              {scope === 'item' && equal.length > 1 && <Option label={`Everywhere it appears (${equal.length})`} checked={same} onChange={setSame} />}
              {scope === 'item' && alike.some((t) => !equal.includes(t)) && (
                <Option label={`Everything like ${shape(current!.text)} (${alike.length})`} checked={similar} onChange={setSimilar} />
              )}
              {applyButton}
            </>
          ) : step.name === 'find' ? (
            <>
              <label className="block space-y-1.5 text-sm text-muted-foreground">
                <span>Text to redact</span>
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  autoComplete="off"
                  autoCorrect="off"
                  className="w-full px-3 py-2 rounded-lg bg-background border border-border text-base text-foreground"
                />
              </label>
              <p className="text-xs text-muted-foreground">Ignores spaces and upper case, and also finds parts of words.</p>
              {applyButton}
            </>
          ) : step.name === 'draw' ? (
            <>
              <p className="text-sm text-muted-foreground">Drag over a picture, a logo or a signature. Cover all of it. To scroll or zoom, cancel first.</p>
              <button onClick={() => setStep({ name: 'overview' })} className="sheet-button w-full">Cancel</button>
            </>
          ) : step.name === 'check' ? (
            <>
              <p className="flex justify-between text-sm text-muted-foreground"><span>{KINDS[current!.kind!] ?? 'Text'}</span><span>{step.index + 1} of {step.queue.length}</span></p>
              <Crop token={current!} width={pages[current!.page].width} height={pages[current!.page].height} render={(scale, clip) => engine.render(id, pdf, current!.page, scale, clip)} />
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => decide(true)} className="sheet-button">Keep visible</button>
                <button onClick={() => decide(false)} className="sheet-button-primary">Redact</button>
              </div>
              <button onClick={() => finish(redaction)} className="w-full min-h-10 text-sm text-muted-foreground cursor-pointer">Skip the check and finish</button>
            </>
          ) : (
            <Done redaction={redaction} outputName={outputName} onEdit={() => setStep({ name: 'overview' })} onNext={onNext} onBack={onBack} />
          )}
        </div>
      </section>
    </div>
  )
}

function Segments<T extends string>({ options, value, onChange }: { options: [value: T, label: string][]; value: T; onChange: (value: T) => void }) {
  return (
    <div className="flex gap-1 p-1 rounded-xl bg-background">
      {options.map(([option, label]) => (
        <button key={option} onClick={() => onChange(option)} aria-pressed={value === option} className={`flex-1 min-h-10 rounded-lg text-sm cursor-pointer ${value === option ? 'bg-border font-medium' : 'text-muted-foreground'}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Toggle({ label, ids, isHidden, onToggle }: { label: string; ids: number[]; isHidden: Set<number>; onToggle: (ids: number[], on: boolean) => void }) {
  const on = ids.every((id) => isHidden.has(id))
  return (
    <button
      onClick={() => onToggle(ids, !on)}
      aria-pressed={on}
      className={`min-h-10 px-3.5 rounded-full border text-sm cursor-pointer ${on ? 'bg-foreground text-background border-foreground font-medium' : 'border-muted-foreground/60 text-muted-foreground'}`}
    >
      {label}
    </button>
  )
}

const ROW = 'w-full min-h-12 px-3.5 flex items-center justify-between gap-3 rounded-xl bg-border text-left text-sm font-medium cursor-pointer'

interface DocumentSheetProps {
  type: DocumentType
  reading: Reading
  useCase?: UseCase
  isHidden: Set<number>
  onPick: (useCase: UseCase) => void
  onToggle: (ids: number[], on: boolean) => void
  onOther: () => void
  onType?: () => void
  onDone: () => void
  children?: ReactNode
}

function DocumentSheet({ type, reading: { fields, groups }, useCase, isHidden, onPick, onToggle, onOther, onType, onDone, children }: DocumentSheetProps) {
  if (!useCase) {
    return (
      <>
        <h2 className="text-lg font-semibold">{type.question}</h2>
        <ul className="space-y-2">
          {type.useCases.map((c) => (
            <li key={c.id}>
              <button onClick={() => onPick(c)} className={ROW}>
                {c.name}
                <span className="shrink-0 text-xs font-normal text-muted-foreground">{c.redact.length ? 'Redact' : 'Best unredacted'}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-2">
          {onType && <button onClick={onType} className="sheet-button">Other document</button>}
          <button onClick={onOther} className={`sheet-button ${onType ? '' : 'col-span-2'}`}>Cancel</button>
        </div>
      </>
    )
  }
  const names = type.fieldNames
  const missing = type === idCard ? [] : useCase.redact.filter((field) => !fields[field])
  return (
    <>
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold">{useCase.name}</h2>
        <p className="text-sm text-muted-foreground">
          {useCase.advice} {useCase.source && <a href={useCase.source.url} target="_blank" rel="noopener noreferrer" className="underline">{useCase.source.name}</a>}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 max-h-[24dvh] overflow-y-auto">
        {Object.entries(fields).map(([id, { name, ids }]) => <Toggle key={id} label={name} ids={ids} isHidden={isHidden} onToggle={onToggle} />)}
      </div>
      {groups && <p className="text-xs text-muted-foreground">{count(groups.length, 'booking')} found. Tap one on the page to redact or show it.</p>}
      {missing.length > 0 && (
        <p className="flex gap-2 text-xs text-warning">
          <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
          <span>Not found: {missing.map((field) => names[field]).join(', ')}. If you see them on the page, tap them after Continue.</span>
        </p>
      )}
      {children}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={onOther} className="sheet-button">Other choice</button>
        <button onClick={onDone} className="sheet-button-primary">Continue</button>
      </div>
    </>
  )
}

function Option({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center justify-between min-h-10 text-sm cursor-pointer">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-primary" />
    </label>
  )
}

/** The place in the original file, large enough to read on a phone. */
function Crop({ token, width, height, render }: { token: Token; width: number; height: number; render: (scale: number, clip: Rect) => Promise<Blob> }) {
  const [x0, y0, x1, y1] = token.box
  const clipWidth = Math.min(Math.max(x1 - x0 + 60, 220), width)
  const left = Math.min(Math.max((x0 + x1 - clipWidth) / 2, 0), width - clipWidth)
  const top = Math.max(y0 - 14, 0)
  const clip: Rect = [left, top, left + clipWidth, Math.min(y1 + 14, height)]
  const [image, setImage] = useState({ id: -1, url: '' })

  useEffect(() => {
    let current = true
    render(Math.min(1400 / clipWidth, 4), clip).then((blob) => {
      if (current) setImage({ id: token.id, url: URL.createObjectURL(blob) })
    }, () => {})
    return () => {
      current = false
    }
    // the rest follows from the token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token.id])

  useEffect(() => () => URL.revokeObjectURL(image.url), [image.url])

  const size = { width: clip[2] - clip[0], height: clip[3] - clip[1] }
  return (
    <div className="relative mx-auto overflow-hidden rounded-lg bg-white" style={{ aspectRatio: `${size.width} / ${size.height}`, maxHeight: '26dvh' }}>
      {image.id === token.id && <img src={image.url} alt={token.text} className="absolute inset-0 w-full h-full" />}
      <div className="absolute rounded-sm bg-primary/25 outline-2 outline-[#c8431f]" style={place([x0 - left, y0 - top, x1 - left, y1 - top], size)} />
    </div>
  )
}

function Done({ redaction: { tokens, hidden, result }, outputName, onEdit, onNext, onBack }: { redaction: Redaction; outputName: string; onEdit: () => void; onNext?: () => void; onBack: () => void }) {
  const isHidden = new Set(hidden)
  const texts = new Set(tokens.filter((t) => isHidden.has(t.id) && t.core && t.text.length > 2).map((t) => t.text.toLowerCase()))
  const left = tokens.filter((t) => !isHidden.has(t.id) && t.core && texts.has(t.text.toLowerCase()))
  const drawn = hidden.filter((h) => !tokens[h].core).length
  return (
    <>
      <h2 className="text-lg font-semibold">Your copy is ready</h2>
      <ul className="space-y-2 text-sm">
        <Fact>{[hidden.length > drawn && count(hidden.length - drawn, 'text'), drawn && count(drawn, 'area')].filter(Boolean).join(' and ')} deleted from the file, not just covered</Fact>
        <Fact>Opened the copy again: no text is left under the boxes</Fact>
        <Fact>Author, attachments and older versions removed</Fact>
        {left.length > 0 && (
          <li className="flex gap-2.5 text-warning">
            <TriangleAlert className="w-5 h-5 shrink-0" aria-hidden />
            <span>
              {new Set(left.map((t) => t.text.toLowerCase())).size > 1
                ? `Some redacted texts are still visible in ${count(left.length, 'other place')}, for example “${left[0].text}”`
                : `“${left[0].text}” is still visible in ${count(left.length, 'other place')}`}
            </span>
          </li>
        )}
      </ul>
      <div className="grid grid-cols-3 gap-2">
        <button onClick={onEdit} className="sheet-button">Edit</button>
        <button onClick={onNext ?? onBack} className="sheet-button">{onNext ? 'Next file' : 'All files'}</button>
        <button onClick={() => share(result!, outputName)} className="sheet-button-primary">Save</button>
      </div>
    </>
  )
}

const Fact = ({ children }: { children: React.ReactNode }) => (
  <li className="flex gap-2.5"><Check className="w-5 h-5 shrink-0 text-primary" aria-hidden /><span>{children}</span></li>
)
