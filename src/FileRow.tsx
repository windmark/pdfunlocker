import { useState } from 'react'
import { AlertCircle, Check, ChevronRight, Download, Loader2, Lock, TriangleAlert, X } from 'lucide-react'
import { canSave, type PdfFile } from './App'
import { formatSize } from './files'
import { PasswordForm } from './PasswordForm'
import { isChanged, isDraft } from './redaction'

interface Props {
  item: PdfFile
  redacting: boolean
  /** Set when each file gets its own password. */
  onPassword?: (password: string) => Promise<void>
  onRedact: () => void
  onDownload: () => void
  onRemove: () => void
}

/** A document with a black line. */
const RedactIcon = ({ className }: { className: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 17.5h3" />
    <path d="M9 13.5h6" strokeWidth={3.5} strokeLinecap="butt" />
  </svg>
)

function describe({ status, message, redaction, wasEncrypted }: PdfFile, redacting: boolean) {
  if (status === 'processing') return { Icon: Loader2, text: 'Processing…', color: 'text-muted-foreground', spin: 'animate-spin' }
  if (status === 'error') return { Icon: AlertCircle, text: message, color: 'text-destructive' }
  if (status === 'needs-password') return { Icon: Lock, text: 'Password required', color: 'text-primary' }
  if (isDraft(redaction)) return { Icon: RedactIcon, text: `${redaction!.hidden.length} to redact, not finished`, color: 'text-warning' }
  if (redaction?.result) return { Icon: Check, text: `${redaction.hidden.length} redacted`, color: 'text-primary' }
  if (redacting) return { Icon: RedactIcon, text: 'Nothing redacted yet', color: 'text-muted-foreground' }
  return { Icon: Check, text: wasEncrypted ? 'Unlocked' : 'No password needed', color: 'text-primary' }
}

export function FileRow({ item, redacting, onPassword, onRedact, onDownload, onRemove }: Props) {
  const { Icon, text, color, spin = '' } = describe(item, redacting)
  const { name, size } = item
  const [confirm, setConfirm] = useState(false)
  const isOpen = item.status === 'unlocked'
  const canDownload = canSave(item, redacting)
  const label = (
    <>
      <Icon className={`w-5 h-5 shrink-0 ${color} ${spin}`} aria-hidden />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium truncate" title={name}>{name}</span>
        <span className="block text-xs text-muted-foreground">
          {formatSize(size)} <span className={`ml-2 ${color}`}>{text}</span>
        </span>
      </span>
    </>
  )

  return (
    <li className="rounded-xl bg-secondary p-3 animate-fade-in space-y-2">
      <div className="flex items-center gap-1">
        {redacting && isOpen ? (
          <button onClick={onRedact} className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
            {label}
            {!canDownload && <ChevronRight className="w-4 h-4 m-2 shrink-0 text-muted-foreground" aria-hidden />}
          </button>
        ) : (
          <div className="flex-1 min-w-0 flex items-center gap-3">{label}</div>
        )}
        {isOpen && !redacting && (
          <button onClick={onRedact} aria-label={`Redact ${name}`} className="icon-button -my-1"><RedactIcon className="w-4 h-4" /></button>
        )}
        {canDownload && (
          <button onClick={onDownload} aria-label={`Download ${name}`} className="icon-button -my-1"><Download className="w-4 h-4" /></button>
        )}
        {item.status !== 'processing' && (
          <button onClick={() => (isChanged(item.redaction) ? setConfirm(true) : onRemove())} aria-label={`Remove ${name}`} className="icon-button -my-1 -mr-1"><X className="w-4 h-4" /></button>
        )}
      </div>
      {confirm && (
        <div role="alertdialog" aria-label={`Remove ${name}?`} className="space-y-2">
          <p className="text-sm">Remove this file and lose your changes?</p>
          <div className="grid grid-cols-2 gap-2">
            <button autoFocus onClick={() => setConfirm(false)} className="sheet-button">Keep</button>
            <button onClick={onRemove} className="sheet-button-primary">Remove</button>
          </div>
        </div>
      )}
      {item.brokeSignature && (
        <p className="flex gap-2 text-xs text-warning">
          <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden />
          This file was signed. The signature is not valid in the unlocked copy, so keep the original.
        </p>
      )}
      {onPassword && item.status === 'needs-password' && (
        <PasswordForm label={`Password for ${name}`} error={item.message} onSubmit={onPassword} />
      )}
    </li>
  )
}
