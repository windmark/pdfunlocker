/** Shared by all document types: finds labelled values in the text, and describes who may see them. */
import { union, type Rect, type Token } from './details'

export interface Field { name: string; ids: number[] }
export type Fields = Record<string, Field>

export interface UseCase {
  id: string
  name: string
  /** The fields that are redacted when the user picks this case. */
  redact: string[]
  advice: string
  source?: { name: string; url: string }
}

export interface Reading {
  fields: Fields
  /** Ids that belong together, such as the lines of one booking. A tap switches all of them. */
  groups?: number[][]
}

export interface DocumentType {
  id: string
  name: string
  question: string
  useCases: UseCase[]
  /** Also names the fields that were not found. */
  fieldNames: Record<string, string>
  /** Returns undefined when the text is not from such a document. With `force`, the user already said that it is. */
  read: (tokens: Token[], force?: boolean) => Reading | undefined
}

export interface Rule {
  name: string
  /** What the form prints next to or above the value. */
  labels: string
  /** What a value looks like. It keeps a wrong neighbour out. */
  value: RegExp
  /** Values that are clear without a label. */
  pattern?: RegExp
  /** The value can have several words or groups of digits. */
  long?: boolean
  /** The label itself is private too, for example "Pfändung". */
  withLabel?: boolean
  /** The same number often also stands in the address or at the bottom. */
  everywhere?: boolean
}

export const AMOUNT = /^[-+]?\d{1,3}(?:\.?\d{3})*(?:,\d{1,2})?[-+]?(?: ?(?:€|EUR|%))?$/
export const DATE = /^\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})$/
export const BANK: Rule = { name: 'Bank account', labels: 'iban|bic|swift|konto(?:[- ]?(?:nr\\.?|nummer))?|blz|bankleitzahl|bankverbindung', value: /^(?=.*[\d\p{Lu}])[\p{Lu}\d*][\p{Lu}\d* ]{4,}$/u, pattern: /(?<![\p{L}\d])[A-Z]{4}DE[A-Z\d]{2}(?:[A-Z\d]{3})?(?![\p{L}\d])/gu, long: true }

export const isText = (t: Token) => t.core !== undefined
export const boxOf = (tokens: Token[]): Rect => union(tokens.map((t) => t.box))
const sameRow = (a: Rect, b: Rect) => Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5 * Math.min(a[3] - a[1], b[3] - b[1])
const gapX = (a: Rect, b: Rect) => Math.max(a[0] - b[2], b[0] - a[2], 0)
const bare = (text: string) => text.replace(/^[:|]+|[:;|*]+$/g, '')
/** A sign, unit or currency that stands apart from its number. */
const isUnit = (t: Token) => /^[-+%€]$|^EUR$/.test(t.text)

export interface Row { page: number; tokens: Token[]; text: string; box: Rect; cut: (from: number, to: number) => Token[] }

function toRow(tokens: Token[]): Row {
  let text = ''
  const starts = tokens.map((t) => {
    const start = text.length
    text += `${t.text} `
    return start
  })
  /** The tokens that a part of the text touches. */
  const cut = (from: number, to: number) => tokens.filter((t, i) => starts[i] < to && starts[i] + t.text.length > from)
  return { page: tokens[0].page, tokens, text, box: boxOf(tokens), cut }
}

/** The lines of text as the file has them. The cells of a table can be separate lines. */
export const toLines = (tokens: Token[]): Row[] => [...Map.groupBy(tokens.filter(isText), (t) => t.line).values()].map(toRow)

/** Everything at the same height is one row, also across the columns of a table. */
export function toRows(tokens: Token[]): Row[] {
  const middle = (t: Token) => (t.box[1] + t.box[3]) / 2
  const sorted = tokens.filter(isText).sort((a, b) => a.page - b.page || middle(a) - middle(b))
  const rows: Token[][] = []
  for (const t of sorted) {
    const first = rows.at(-1)?.[0]
    if (first && first.page === t.page && middle(t) - middle(first) < (first.box[3] - first.box[1]) / 2) rows.at(-1)!.push(t)
    else rows.push([t])
  }
  return rows.map((row) => toRow(row.sort((a, b) => a.box[0] - b.box[0])))
}

/** Leaves out the fields without a value. */
export function toFields(names: Record<string, string>, found: Record<string, Iterable<Token>>): Fields {
  const fields: Fields = {}
  for (const [id, name] of Object.entries(names)) {
    const ids = [...new Set([...(found[id] ?? [])].map((t) => t.id))]
    if (ids.length) fields[id] = { name, ids }
  }
  return fields
}

interface Label { field: string; tokens: Token[]; box: Rect }

/** Returns the values of each rule. `accept` gets the number of different labels and decides if this is the right document. */
export function findFields(all: Token[], rules: Record<string, Rule>, accept: (labels: number) => boolean = () => true): Fields | undefined {
  const tokens = all.filter(isText)
  const labels: Label[] = []
  const found = new Map<string, Set<Token>>()
  const add = (field: string, values: Token[]) => values.forEach((t) => found.set(field, (found.get(field) ?? new Set()).add(t)))
  const entries = Object.entries(rules)

  for (const { text, cut } of toLines(tokens)) {
    for (const [field, { labels: words, pattern }] of entries) {
      for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\d-])(?:${words})(?![\\p{L}\\d])`, 'giu'))) {
        const parts = cut(match.index, match.index + match[0].trimEnd().length)
        // "Kirchensteuer" is also part of a longer label, and the longer one wins.
        const rival = labels.find((l) => l.tokens.some((t) => parts.includes(t)))
        if (rival && rival.tokens.length >= parts.length) continue
        if (rival) labels.splice(labels.indexOf(rival), 1)
        labels.push({ field, tokens: parts, box: boxOf(parts) })
      }
      // "Krankenkasse" says nothing without the name, and it is also the label of the field.
      if (pattern) for (const match of text.matchAll(pattern)) add(field, cut(match.index, match.index + match[0].length).filter((t) => t.text !== 'Krankenkasse'))
    }
  }
  if (!accept(new Set(labels.map((l) => l.field)).size)) return undefined

  const isLabel = new Set(labels.flatMap((l) => l.tokens))
  const pages = Map.groupBy(tokens, (t) => t.page)
  for (const label of labels) {
    const { value, withLabel, long } = rules[label.field]
    const page = pages.get(label.tokens[0].page)!
    const fits = (t: Token) => !isLabel.has(t) && value.test(bare(t.text))

    // First the value to the right, as in "Steuerklasse 3". A table can have more columns, such as base, rate and amount.
    const right = page.filter((t) => t.box[0] >= label.box[2] - 1 && sameRow(t.box, label.box)).sort((a, b) => a.box[0] - b.box[0])
    const values: Token[] = []
    for (const t of right) {
      if (!bare(t.text)) continue
      // The rest of a private label, as in "VWL Überweisung".
      if (withLabel && !values.length && !fits(t) && !isLabel.has(t) && t.line === label.tokens[0].line) {
        label.tokens.push(t)
        continue
      }
      if (!fits(t) && !(values.length && isUnit(t))) break
      values.push(t)
      if (value !== AMOUNT) break
    }
    // Else the value below, as in the grid of a DATEV form. It belongs to the closest label above it.
    if (!values.length) {
      const height = label.box[3] - label.box[1]
      const below = page.filter((t) => t.box[1] >= label.box[1] + height * 0.6 && t.box[1] - label.box[3] < height * 1.8 && gapX(t.box, label.box) < height && fits(t))
      const top = Math.min(...below.map((t) => t.box[1]))
      const siblings = labels.filter((l) => l.tokens[0].page === label.tokens[0].page && sameRow(l.box, label.box))
      const center = (b: Rect) => (b[0] + b[2]) / 2
      const far = (l: Label, t: Token) => gapX(l.box, t.box) * 100 + Math.abs(center(l.box) - center(t.box))
      values.push(...below.filter((t) => t.box[1] - top < height / 2 && siblings.every((l) => far(label, t) <= far(l, t))))
    }
    // Take the rest of a value that has several words, and a sign or unit behind a number.
    for (const first of [...values]) {
      for (const t of page.filter((t) => t.line === first.line && t.id > first.id)) {
        if (!isUnit(t) && !(long && fits(t))) break
        values.push(t)
        if (!long) break
      }
    }
    if (values.length) add(label.field, withLabel ? [...label.tokens, ...values] : values)
  }
  if (rules.bank) for (const t of tokens) if (t.kind === 'iban') add('bank', [t])
  for (const [field, { everywhere }] of entries) {
    if (!everywhere) continue
    const core = (t: Token) => t.text.replace(/[^\p{L}\d]/gu, '') // the address can have *00417*
    const values = new Set([...(found.get(field) ?? [])].map(core).filter((text) => text.replace(/\D/g, '').length >= 4))
    add(field, tokens.filter((t) => values.has(core(t))))
  }
  return toFields(Object.fromEntries(entries.map(([id, { name }]) => [id, name])), Object.fromEntries(found))
}

/** What to redact for a use case. Keeps everything that the user picked outside the fields. */
export function preset({ fields }: Reading, hidden: number[], redact: string[]): number[] {
  const known = new Set(Object.values(fields).flatMap((field) => field.ids))
  return [...hidden.filter((id) => !known.has(id)), ...redact.flatMap((id) => fields[id]?.ids ?? [])]
}

/** Sources that several documents share. The advice was checked in December 2026. */
export const DSK = { name: 'Data protection authorities (DSK)', url: 'https://www.datenschutzkonferenz-online.de/media/oh/OH_Einholung_von_Selbstauskuenften_Mietinteressenten_V2.pdf' }
export const LOAN: UseCase = {
  id: 'loan',
  name: 'Loan',
  redact: [],
  advice: 'Best send the original. Loan portals such as CHECK24 say never to redact. Ask your bank first if you want to hide something.',
  source: { name: 'CHECK24', url: 'https://www.check24.de/kredit/sofortkredit/ratgeber/bewilligung-personenabhaengig' },
}
