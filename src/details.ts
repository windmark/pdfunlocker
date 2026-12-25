/** Finds private details in the text of a PDF. Pure code, so the tests need no PDF. */

export type Rect = [x0: number, y0: number, x1: number, y1: number]
export type Kind = 'name' | 'address' | 'iban' | 'contact' | 'number' | 'amount' | 'date' | 'drawn'

export interface Line {
  page: number
  block: number
  /** One entry for each character. */
  chars: string[]
  /** The area to paint black, for each character. */
  boxes: Rect[]
  /** A thin strip through the middle of each character. It never touches the lines above and below. */
  cores: Rect[]
}

/** The smallest thing a tap selects: a word, or a full detail such as an IBAN. */
export interface Token {
  id: number
  page: number
  block: number
  line: number
  text: string
  kind?: Kind
  box: Rect
  /** Missing for a box that the user drew. */
  core?: Rect
}

export const KINDS: Record<Kind, string> = {
  name: 'Name',
  address: 'Address',
  iban: 'IBAN',
  contact: 'Email and phone',
  number: 'Reference number',
  amount: 'Amount',
  date: 'Date',
  drawn: 'Drawn box',
}

/** Amounts and dates stay visible at first, because a proof of payment needs them. */
const NOT_SUGGESTED: Kind[] = ['amount', 'date']
export const suggested = (tokens: Token[]) => tokens.filter((t) => t.kind && !NOT_SUGGESTED.includes(t.kind)).map((t) => t.id)

interface Span { start: number; end: number; kind: Kind }

const IBAN_LENGTH: Record<string, number> = {
  AT: 20, BE: 16, CH: 21, CZ: 24, DE: 22, DK: 18, ES: 24, FI: 18, FR: 27, GB: 22, IE: 22, IT: 27, LI: 21, LU: 20, NL: 18, NO: 15, PL: 28, PT: 25, SE: 24,
}
const WORD = String.raw`[\p{Lu}][\p{L}'’-]+`
const LABEL = new RegExp(
  String.raw`(?:(?:kunden|vertrags|vertragskonto|rechnungs|mitglieds|versicherungs|versicherten|personal|zähler|buchungs|auftrags|angebots|bestell|konto|sozialversicherungs|steuer|steuer-?ident|beleg|referenz|aktenzeichen|ausweis)[\p{L}]*[ -]?(?:nummer|nr\.?|id\b|identifikationsnummer)|(?:customer|account|contract|invoice|member|policy|order|reference|tax|personnel|passport)[ -]?(?:number|no\.?|id\b)|idnr\.?|steuer-?id\b|aktenzeichen|vertragskonto)[ :.]*`, 'giu')
const VALUE = /[\p{Lu}]{0,4}[-/]?\d[\d\p{Lu}./-]*(?: [\d\p{Lu}./-]*\d[\d\p{Lu}./-]*)*/uy

const PATTERNS: [Kind, RegExp][] = [
  ['contact', /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/giu],
  ['date', /(?<![\d.])\d{1,2}\. ?\d{1,2}\. ?(?:\d{4}|\d{2})(?![\d.])|(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)|(?<![\d/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\d/])|(?<!\d)\d{1,2}\. (?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember) \d{4}/giu],
  ['contact', /(?<![\d.,/-])(?:\+|00)[1-9]\d{0,2}[ (/.-]*\d[\d ()/.-]{5,}\d|(?<![\d.,/-])\(?0[1-9]\d{1,4}\)?[ /-]{1,3}\d[\d /-]{3,}\d|(?<![\d.,/-])01[5-7]\d{8,9}(?!\d)/gu],
  ['amount', /(?:€|EUR|\$|£|CHF|SEK) ?\d[\d.,']*\d|(?<![\d.,])\d{1,3}(?:[. ]\d{3})*,\d{2}(?!\d)(?: ?(?:€|EUR|CHF|SEK|kr))?|(?<![\d.,])\d[\d.,]* ?(?:€|EUR|CHF|SEK|kr)(?!\p{L})/gu],
  ['address', new RegExp(String.raw`(?:${WORD}[ -])?(?:Straße|Strasse|Str\.|Weg|Platz|Allee|Gasse|Ring|Damm|Ufer|Hof) \d+ ?[a-z]?(?![\p{L}\d])|(?<![\p{L}])(?:(?:Am|An der|Auf dem|Im|In der|Zur|Zum) )?\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|platz|allee|gasse|ring|damm|ufer|hof|steig|berg) ?\d+ ?[a-z]?(?![\p{L}\d])`, 'gu')],
  ['address', /(?<![\d.,])(?:D-)?\d{5} [\p{Lu}][\p{L}.-]+(?: (?:am|an der|im|ob der)? ?[\p{Lu}][\p{L}.-]+)?/gu],
  ['address', new RegExp(String.raw`(?<!\d)\d{1,4} (?:${WORD} ){1,2}(?:Street|St|Road|Rd|Avenue|Ave|Lane|Drive)\b`, 'gu')],
  ['name', new RegExp(String.raw`(?<=(?:^|[^\p{L}])(?:Herrn?|Frau|Mr\.?|Mrs\.?|Ms\.?) (?:Dr\. |Prof\. )*)${WORD}(?: ${WORD}){0,2}`, 'gu')],
  ['name', new RegExp(String.raw`(?<=(?:Guten Tag|Hallo|Dear|Hello|Name:|Kontoinhaber:?|Versicherte[r]?:|Empfänger:) (?!Herr|Frau|Mr|Ms|Damen))${WORD}(?: ${WORD}){0,2}`, 'gu')],
]
const FULL_NAME = new RegExp(String.raw`^\s*(?:(?:Herrn?|Frau|Familie|Dr\.|Prof\.) )*(${WORD}(?: ${WORD}){1,3})\s*$`, 'u')
const COMPANY = /\b(?:GmbH|AG|KG|mbH|UG|SE|GbR|Ltd|Inc|Bank|Versicherung|Stadtwerke|Stadt|Amt|Finanzamt|Verein|Rechnung|Angebot|Vertrag)\b/iu

export function isIban(text: string): boolean {
  const code = text.replace(/\s/g, '')
  if (!/^[A-Z]{2}\d{2}[A-Z\d]+$/.test(code) || IBAN_LENGTH[code.slice(0, 2)] !== code.length) return false
  let rest = 0
  for (const c of code.slice(4) + code.slice(0, 4)) {
    const n = parseInt(c, 36)
    rest = (rest * (n > 9 ? 100 : 10) + n) % 97
  }
  return rest === 1
}

function findIbans(text: string): Span[] {
  const spans: Span[] = []
  for (const { index } of text.matchAll(/(?<![\p{L}\d])[A-Z]{2}\d{2}/gu)) {
    const length = IBAN_LENGTH[text.slice(index, index + 2)]
    let end = index
    for (let n = 0; n < length && end < text.length; end++) if (/\S/.test(text[end])) n++
    if (isIban(text.slice(index, end))) spans.push({ start: index, end, kind: 'iban' })
  }
  return spans
}

function valueAt(text: string, from: number): Span | undefined {
  VALUE.lastIndex = from
  const match = VALUE.exec(text)
  // Fewer than 4 digits is more often a page or a list number.
  return match && match[0].replace(/\D/g, '').length >= 4 ? { start: from, end: from + match[0].length, kind: 'number' } : undefined
}

/** In a form or table, the value is a line of its own to the right of the label. */
function lineToTheRight(lines: Line[], from: Line): Line | undefined {
  const [, y0, x1, y1] = from.boxes.at(-1)!
  const middle = (y0 + y1) / 2
  const right = lines.filter((l) => l.page === from.page && l.boxes[0][0] >= x1 && l.boxes[0][1] < middle && l.boxes[0][3] > middle)
  return right.sort((a, b) => a.boxes[0][0] - b.boxes[0][0])[0]
}

const union = (rects: Rect[]): Rect => [
  Math.min(...rects.map((r) => r[0])), Math.min(...rects.map((r) => r[1])), Math.max(...rects.map((r) => r[2])), Math.max(...rects.map((r) => r[3])),
]
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function toTokens(allLines: Line[]): Token[] {
  const lines = allLines.filter((l) => l.chars.some((c) => c.trim()))
  const texts = lines.map((l) => l.chars.join('').replace(/\s/g, ' '))
  const spans: Span[][] = lines.map(() => [])
  // The first finding wins, so the reliable patterns come first.
  const add = (i: number, span: Span) => {
    if (span.end > span.start && !spans[i].some((s) => s.start < span.end && span.start < s.end)) spans[i].push(span)
  }

  texts.forEach((text, i) => {
    findIbans(text).forEach((span) => add(i, span))
    for (const match of text.matchAll(PATTERNS[0][1])) add(i, { start: match.index, end: match.index + match[0].length, kind: 'contact' })
    for (const match of text.matchAll(LABEL)) {
      const end = match.index + match[0].length
      const value = valueAt(text, end)
      if (value) add(i, value)
      else if (end >= text.trimEnd().length) {
        const next = lineToTheRight(lines, lines[i])
        const right = next && valueAt(texts[lines.indexOf(next)], 0)
        if (next && right) add(lines.indexOf(next), right)
      }
    }
  })
  texts.forEach((text, i) => {
    for (const [kind, pattern] of PATTERNS.slice(1)) {
      for (const match of text.matchAll(pattern)) add(i, { start: match.index, end: match.index + match[0].trimEnd().length, kind })
    }
  })

  // The line above a street is the name of the person or company who lives there.
  texts.forEach((text, i) => {
    const name = FULL_NAME.exec(text)
    const below = lines[i + 1]?.page === lines[i].page && spans[i + 1].find((s) => s.kind === 'address')
    if (name && below && /^\D/.test(texts[i + 1].trim()) && !COMPANY.test(text)) {
      const start = text.indexOf(name[1])
      add(i, { start, end: start + name[1].length, kind: 'name' })
    }
  })
  // A name that is known in one place is private in every place, also the surname alone.
  const names = new Set(spans.flatMap((list, i) => list.filter((s) => s.kind === 'name').map((s) => texts[i].slice(s.start, s.end))))
  const known = [...names].flatMap((name) => {
    const words = name.split(' ')
    const surname = words.at(-1)!
    return words.length > 1 ? [name, `${surname}, ${words.slice(0, -1).join(' ')}`, ...(surname.length > 3 ? [surname] : [])] : [name]
  }).sort((a, b) => b.length - a.length)
  if (known.length) {
    const pattern = new RegExp(String.raw`(?<![\p{L}])(?:${known.map(escape).join('|')})(?![\p{L}])`, 'gu')
    texts.forEach((text, i) => {
      for (const match of text.matchAll(pattern)) add(i, { start: match.index, end: match.index + match[0].length, kind: 'name' })
    })
  }

  const tokens: Token[] = []
  lines.forEach((line, i) => {
    const push = (start: number, end: number, kind?: Kind) => tokens.push({
      id: tokens.length, page: line.page, block: line.block, line: i, kind,
      text: texts[i].slice(start, end), box: union(line.boxes.slice(start, end)), core: union(line.cores.slice(start, end)),
    })
    const words = (start: number, end: number) => {
      for (const match of texts[i].slice(start, end).matchAll(/\S+/g)) push(start + match.index, start + match.index + match[0].length)
    }
    let at = 0
    for (const span of spans[i].sort((a, b) => a.start - b.start)) {
      words(at, span.start)
      push(span.start, span.end, span.kind)
      at = span.end
    }
    words(at, texts[i].length)
  })
  return tokens
}

const squash = (text: string) => text.toLowerCase().replace(/\s/g, '')
export const shape = (text: string) => text.replace(/\d/g, '#')

export const sameText = (tokens: Token[], token: Token) =>
  token.kind === 'drawn' ? [token] : tokens.filter((t) => t.kind !== 'drawn' && squash(t.text) === squash(token.text))

/** Numbers that are written in the same way, for example "#### ####". */
export const sameShape = (tokens: Token[], token: Token) =>
  token.kind !== 'drawn' && /\d{2}/.test(token.text) ? tokens.filter((t) => shape(t.text) === shape(token.text)) : []

/** Finds a text in each line. Ignores spaces and upper case, and matches parts of words. */
export function find(tokens: Token[], query: string): Token[] {
  const wanted = squash(query)
  if (!wanted) return []
  const lines = Map.groupBy(tokens.filter((t) => t.kind !== 'drawn'), (t) => t.line)
  return [...lines.values()].flatMap((line) => {
    const text = line.map((t) => squash(t.text)).join('')
    const hits: number[] = []
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) hits.push(at)
    let start = 0
    return line.filter((t) => {
      const from = start
      start += squash(t.text).length
      return hits.some((hit) => hit < start && hit + wanted.length > from)
    })
  })
}
