import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

interface Props {
  label: string
  error?: string
  onSubmit: (password: string) => Promise<void>
}

export function PasswordForm({ label, error, onSubmit }: Props) {
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const Icon = visible ? EyeOff : Eye

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (!password || busy) return
        setBusy(true)
        await onSubmit(password)
        setBusy(false)
      }}
    >
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <input
            type={visible ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter password"
            aria-label={label}
            aria-invalid={!!error}
            // The password of a document is not a login, so keep password managers away.
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            data-form-type="other"
            className="w-full pl-3 pr-10 py-2 rounded-lg bg-background border border-border text-base placeholder:text-muted-foreground"
          />
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 px-3 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <Icon className="w-4 h-4" />
          </button>
        </div>
        <button type="submit" disabled={!password || busy} className="button-primary rounded-lg">{busy ? 'Unlocking…' : 'Unlock'}</button>
      </div>
      {error && !busy && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </form>
  )
}
