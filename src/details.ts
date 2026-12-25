/** Finds private details in the text of a PDF. Pure code, so the tests need no PDF. */

export type Rect = [x0: number, y0: number, x1: number, y1: number]
export type Kind = 'name' | 'address' | 'iban' | 'contact' | 'number' | 'amount' | 'date' | 'picture' | 'drawn'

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
  /** Missing for a picture and for a box that the user drew. */
  core?: Rect
  /** Set for a part of an ID card, see idcard.ts. */
  part?: { field: string; card: Rect }
}

export const KINDS: Record<Kind, string> = {
  name: 'Name',
  address: 'Address',
  iban: 'IBAN',
  contact: 'Email and phone',
  number: 'Reference number',
  amount: 'Amount',
  date: 'Date',
  picture: 'Picture',
  drawn: 'Drawn box',
}

interface Span { start: number; end: number; kind: Kind }

const IBAN_LENGTH = Object.fromEntries((
  'AD24 AE23 AL28 AT20 BA20 BE16 BG22 CH21 CY28 CZ24 DE22 DK18 EE20 ES24 FI18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 HR21 HU28 IE22 IL23 IS26 IT27 ' +
  'LI21 LT20 LU20 LV21 MC27 MD24 ME22 MK19 MT31 NL18 NO15 PL28 PT25 RO24 RS22 SE24 SI19 SK24 SM27 TR26 UA29 VA22 XK20'
).split(' ').map((entry) => [entry.slice(0, 2), Number(entry.slice(2))]))
const WORD = String.raw`[\p{Lu}][\p{L}'’-]+`
const LABEL = new RegExp(
  String.raw`(?:(?:kunden|vertrags|vertragskonto|rechnungs|mitglieds|versicherungs|versicherten|personal|pers\.?[ -]?|zähler|buchungs|auftrags|angebots|bestell|konto|sozialversicherungs|steuer|steuer-?ident|beleg|referenz|aktenzeichen|ausweis)[\p{L}]*[ -]?(?:nummer|nr\.?|id\b|identifikationsnummer)|(?:customer|account|contract|invoice|member|policy|order|reference|tax|personnel|passport)[ -]?(?:number|no\.?|id\b)|(?:angebot|rechnung|auftrag|bestellung|vertrag|quote|invoice)s?[ -]?(?:nr\.?|no\.)|idnr\.?|steuer-?id\b|aktenzeichen|vertragskonto)[ :.]*`, 'giu')
const VALUE = /[\p{Lu}]{0,4}[-/]?\d[\d\p{Lu}./-]*(?: [\d\p{Lu}./-]*\d[\d\p{Lu}./-]*)*/uy

const PATTERNS: [Kind, RegExp][] = [
  ['contact', /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/giu],
  ['date', /(?<![\d.])\d{1,2}\. ?\d{1,2}\. ?(?:\d{4}|\d{2})(?![\d.])|(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)|(?<![\d/])\d{1,2}\/\d{1,2}\/\d{2,4}(?![\d/])|(?<!\d)\d{1,2}\. (?:Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember) \d{4}/giu],
  ['contact', /(?<![\d.,/-])(?:\+|00)[1-9]\d{0,2}[ (/.-]*\d[\d ()/.-]{5,}\d|(?<![\d.,/-])\(?0[1-9]\d{1,4}\)?[ /-]{1,3}\d[\d /-]{3,}\d|(?<![\d.,/-])01[5-7]\d{8,9}(?!\d)/gu],
  ['amount', /(?:€|EUR|\$|£|CHF|SEK) ?\d[\d.,']*\d|(?<![\d.,])\d{1,3}(?:[. ]\d{3})*,\d{2}(?!\d)(?: ?(?:€|EUR|CHF|SEK|kr))?|(?<![\d.,])\d[\d.,]* ?(?:€|EUR|CHF|SEK|kr)(?!\p{L})/gu],
  ['address', new RegExp(String.raw`(?:${WORD}[ -])?(?:Straße|Strasse|Str\.|Weg|Platz|Allee|Gasse|Ring|Damm|Ufer|Hof) \d+ ?[a-z]?(?![\p{L}\d])|(?<![\p{L}])(?:(?:Am|An der|Auf dem|Im|In der|Zur|Zum) )?\p{Lu}[\p{L}-]*(?:straße|strasse|str\.|weg|platz|allee|gasse|ring|damm|ufer|hof|steig|berg) ?\d+ ?[a-z]?(?![\p{L}\d])`, 'gu')],
  ['address', /(?<![\d.,])(?:D-)?(?!00)\d{5} [\p{Lu}][\p{L}.-]+(?: (?:am|an der|im|ob der)? ?[\p{Lu}][\p{L}.-]+)?/gu],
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

interface Place { line: number; at: number; char: string }

/** The text of each row across the pieces it is made of, because a form can print an IBAN in groups or in one box for each character. */
function toRows(lines: Line[]): Place[][] {
  const items = lines.map((l, line) => {
    const box = union(l.boxes)
    return { line, page: l.page, box, middle: (box[1] + box[3]) / 2, height: box[3] - box[1] }
  }).sort((a, b) => a.page - b.page || a.middle - b.middle)
  const rows: (typeof items)[] = []
  for (const item of items) {
    const first = rows.at(-1)?.[0]
    if (first && first.page === item.page && item.middle - first.middle < first.height / 3) rows.at(-1)!.push(item)
    else rows.push([item])
  }
  return rows.flatMap((row) => {
    const parts: Place[][] = []
    let end = -Infinity
    for (const { line, box, height } of row.sort((a, b) => a.box[0] - b.box[0])) {
      if (box[0] - end > 2 * height) parts.push([])
      parts.at(-1)!.push(...lines[line].chars.map((char, at) => ({ line, at, char })), { line, at: -1, char: ' ' })
      end = Math.max(end, box[2])
    }
    return parts
  })
}

/** Finds IBANs by their control digits. After the label "IBAN" also hidden ones such as DE12 XXXX, and those with a typing error. */
function findIbans(lines: Line[]): { line: number; span: Span }[] {
  const rows = toRows(lines)
  return rows.flatMap((row) => {
    const text = row.map(({ char }) => (/\s/.test(char) ? ' ' : char)).join('')
    return [...text.matchAll(/(?<![\p{L}\d])[A-Z] ?[A-Z] ?[\dX*] ?[\dX*](?!\p{Ll})/giu)].flatMap(({ index }) => {
      const length = IBAN_LENGTH[text.slice(index).replace(/ /g, '').slice(0, 2).toUpperCase()]
      const places = row.slice(index).filter(({ char }) => char.trim())
      // At the end of a line, the rest is in the next one.
      const next = rows.find((other) => other[0].line === row.at(-1)!.line + 1 && other !== row)
      if (next && places.length < length) places.push(...next.filter(({ char }) => char.trim()))
      const found = places.slice(0, length)
      const code = found.map(({ char }) => char).join('').toUpperCase()
      const isLabelled = /iban[\s:.]*$/i.test(text.slice(0, index)) && code.length === length && /^[A-Z]{2}[\dX*]{2}[A-Z\d*]+$/.test(code) && code.replace(/[^\dX*]/g, '').length > length / 2
      if (!isIban(code) && !isLabelled) return []
      return [...Map.groupBy(found, ({ line }) => line)].map(([line, part]) => ({ line, span: { start: part[0].at, end: part.at(-1)!.at + 1, kind: 'iban' as const } }))
    })
  })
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

export const union = (rects: Rect[]): Rect => [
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

  findIbans(lines).forEach(({ line, span }) => add(line, span))
  texts.forEach((text, i) => {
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
  !token.core ? [token] : tokens.filter((t) => t.core && squash(t.text) === squash(token.text))

/** Numbers that are written in the same way, for example "#### ####". */
export const sameShape = (tokens: Token[], token: Token) =>
  token.core && /\d{2}/.test(token.text) ? tokens.filter((t) => shape(t.text) === shape(token.text)) : []

/** Finds a text in each line. Ignores spaces and upper case, and matches parts of words. */
export function find(tokens: Token[], query: string): Token[] {
  const wanted = squash(query)
  if (!wanted) return []
  const lines = Map.groupBy(tokens.filter((t) => t.core), (t) => t.line)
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
