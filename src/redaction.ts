import type { Token } from './details'
import type { PageSize } from './redact'

/** The work on one file. */
export interface Redaction {
  pages: PageSize[]
  /** The text of the document, then the boxes that the user drew. A token's id is its index. */
  tokens: Token[]
  /** Ids of the tokens to redact. */
  hidden: number[]
  /** Earlier versions of `hidden`, for undo. */
  past: number[][]
  /** Who an ID copy is for. It is printed over the card. */
  purpose?: string
  /** The finished copy. Any later change removes it. */
  result?: Blob
}

export const change = (redaction: Redaction, hidden: Iterable<number>, tokens = redaction.tokens): Redaction => ({
  ...redaction,
  tokens,
  hidden: [...new Set(hidden)].sort((a, b) => a - b),
  past: [...redaction.past, redaction.hidden],
  result: undefined,
})

export const undo = (redaction: Redaction): Redaction =>
  redaction.past.length ? { ...redaction, hidden: redaction.past.at(-1)!, past: redaction.past.slice(0, -1), result: undefined } : redaction

/** If removing the file would lose something that the user did. */
export const isChanged = (redaction?: Redaction) => !!redaction && (redaction.past.length > 0 || redaction.hidden.length > 0 || !!redaction.purpose)

export const isDraft = (redaction?: Redaction) => !!redaction?.hidden.length && !redaction.result
