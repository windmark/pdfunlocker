import { AlertCircle, Check, Download, Loader2, Lock, TriangleAlert } from 'lucide-react'
import type { PdfFile } from './App'
import { formatSize } from './files'
import { PasswordForm } from './PasswordForm'

const STATUS = {
  processing: { Icon: Loader2, text: 'Processing…', color: 'text-muted-foreground', spin: 'animate-spin' },
  unlocked: { Icon: Check, text: 'Unlocked', color: 'text-primary', spin: '' },
  'needs-password': { Icon: Lock, text: 'Password required', color: 'text-primary', spin: '' },
  error: { Icon: AlertCircle, text: 'Error', color: 'text-destructive', spin: '' },
}

interface Props {
  item: PdfFile
  /** Set when each file gets its own password. */
  onPassword?: (password: string) => Promise<void>
  onDownload: () => void
}

export function FileRow({ item, onPassword, onDownload }: Props) {
  const { Icon, text, color, spin } = STATUS[item.status]
  const { name, size } = item.file

  return (
    <li className="rounded-xl bg-secondary p-3 animate-fade-in space-y-2">
      <div className="flex items-center gap-3">
        <Icon className={`w-5 h-5 shrink-0 ${color} ${spin}`} aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate" title={name}>{name}</p>
          <p className="text-xs text-muted-foreground">
            {formatSize(size)} <span className={`ml-2 ${color}`}>{item.status === 'error' ? item.message : text}</span>
          </p>
        </div>
        {item.status === 'unlocked' && (
          <button
            onClick={onDownload}
            aria-label={`Download ${name} without password`}
            className="p-3 -m-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
          </button>
        )}
      </div>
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
