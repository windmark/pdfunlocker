/** Finds the fields of a German payslip and knows what each recipient needs. Pure code, like details.ts. */
import type { Rect, Token } from './details'

export type Field =
  | 'staffNumber' | 'officialNumbers' | 'birth' | 'religion' | 'churchTax' | 'taxClass' | 'children' | 'allowance' | 'insurer' | 'insuranceKeys'
  | 'entry' | 'absence' | 'taxes' | 'social' | 'deductions' | 'bank' | 'net'

interface Rule {
  name: string
  /** What the form prints next to or above the value. */
  labels: string
  /** What a value looks like. It keeps a wrong neighbour out. */
  value: RegExp
  /** Values that are clear without a label. */
  pattern?: RegExp
  /** The label itself is private too, for example "Pfändung". */
  withLabel?: boolean
  /** The same number often also stands in the address or at the bottom. */
  everywhere?: boolean
}

const AMOUNT = /^[-+]?\d{1,3}(?:\.?\d{3})*(?:,\d{1,2})?[-+]?(?: ?(?:€|EUR|%))?$/
const DATE = /^\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})$/
const INSURERS = 'AOK|TK|Techniker|BARMER|DAK|IKK|KKH|[\\p{L}]*BKK|SBK|hkk|HEK|KNAPPSCHAFT|mhplus'

export const FIELDS: Record<Field, Rule> = {
  staffNumber: { name: 'Staff number', labels: 'pers(?:onal|\\.)?[- ]?(?:nr\\.?|nummer)|mitarbeiter[- ]?(?:nr\\.?|nummer)|kostenstelle|abteilung|arbeitgeber[- ]?(?:nr\\.?|nummer)|betriebsnummer|stammnummer', value: /^(?=.*\d)[\p{L}\d./-]+$/u, everywhere: true },
  officialNumbers: { name: 'Social security and tax ID', labels: 'sv[- ]?(?:nr\\.?|nummer)|(?:sozial|renten)?versicherungs[- ]?(?:nr\\.?|nummer)|steuer[- ]?(?:id(?:ent)?(?:[- ]?nr\\.?)?|identifikationsnummer)|idnr\\.?|steuer-idnr\\.?', value: /^[\d\p{Lu}/ ]*\d[\d\p{Lu}/ ]*$/u, pattern: /(?<![\p{L}\d])\d{2} ?\d{6} ?\p{Lu} ?\d{3}(?![\p{L}\d])/gu, everywhere: true },
  birth: { name: 'Date of birth', labels: 'geburts(?:datum|tag)|geb\\.?[- ]?(?:datum|dat\\.?|am)|geboren(?: am)?', value: DATE, everywhere: true },
  religion: { name: 'Religion', labels: 'konf(?:ession|\\.)?|religion(?:szugehörigkeit)?|kirchensteuermerkmal|ki(?:rchen)?st\\.?-?merkmal|rel\\.', value: /^(?:rk|rom|ev|ak|lt|rf|fr|fa|fb|fg|fm|fs|ib|il|is|iw|jd|jh|vd|keine|ohne|römisch-katholisch|evangelisch|katholisch|-+)(?:[/ ,-]+(?:rk|ev|ak|lt|rf|is|vd|-+))?$/iu },
  churchTax: { name: 'Church tax', labels: 'kirchensteuer|kist\\.?|ki\\.?-?steuer', value: AMOUNT },
  taxClass: { name: 'Tax class', labels: 'st\\.? ?-?kl\\.?|steuerkl(?:asse|\\.)|stkl\\.?|lst-?klasse|faktor', value: /^(?:[1-6]|I{1,3}|IV|VI?)(?:[/,.]\d+)?$|^0,\d{3}$/ },
  children: { name: 'Child allowances', labels: 'ki\\.? ?-?fr(?:ei)?b(?:e?tr)?(?:ä?ge?)?\\.?|kinder(?:freibetr[aä]ge?|frb\\.?)?|kfb|zkf|kind\\.?-?frei\\.?', value: /^\d{1,2}(?:[.,]\d)?$/ },
  allowance: { name: 'Tax allowances', labels: 'freibetrag|freibetr\\.?|st\\.?-?freib\\.?|steuerfreibetrag|hinzurechnung(?:sbetrag)?', value: AMOUNT },
  insurer: { name: 'Health insurer', labels: 'krankenkasse|kk[- ]?(?:name|%)', value: /^(?!\d+$)[\p{L}\d.&-]+$|^\d{2},\d{2}$/u, pattern: new RegExp(`(?<![\\p{L}])(?:${INSURERS})(?![\\p{L}])(?: (?:Krankenkasse|Gesundheit|Plus|Bayern|Nordost|NordWest|Hessen|Sachsen|classic|Südwest|die|Die|\\p{Lu}\\p{L}+))*`, 'gu') },
  insuranceKeys: { name: 'Contribution keys', labels: 'pgrs\\.?|bgrs\\.?|personengruppe(?:nschlüssel)?|beitragsgruppe(?:nschlüssel)?|bgr\\.?-?schl\\.?|midijob|übergangsbereich', value: /^(?:\d{3,4}|\d(?: \d){3}|j|n|ja|nein)$/i },
  entry: { name: 'Start of employment', labels: 'eintritt(?:sdatum)?|austritt(?:sdatum)?|beschäftigt seit|betriebszugehörigkeit', value: DATE },
  absence: { name: 'Vacation and sick days', labels: '(?:vj |rest)?url(?:aub)?s?\\.? ?(?:üb\\.?|anspr(?:uch)?\\.?|tg\\.? ?gen\\.?|tage?|std\\.?|genommen)?|resturlaub|krank(?:h(?:eit)?)?\\.? ?(?:tg\\.?|tage?|std\\.?)?|fehlz(?:eiten)?\\.? ?(?:tg\\.?|tage?|std\\.?)?', value: /^\d{1,3}(?:,\d{1,2})?$/ },
  taxes: { name: 'Wage tax and solidarity surcharge', labels: 'lohnsteuer|lst\\.?|solidaritätszuschlag|solz\\.?|soli\\.?|solid\\.?-?zuschlag|steuerrechtl(?:iche|\\.) abzüge|summe steuern', value: AMOUNT },
  social: { name: 'Social insurance contributions', labels: '(?:kranken|renten|arbeitslosen|pflege)versicherung|(?:kv|rv|av|pv)(?:-beitrag|-an|-anteil)?|(?:kv|rv|av|pv)-?beitrag|sv-rechtl(?:iche|\\.) abzüge', value: AMOUNT },
  deductions: { name: 'Personal deductions', labels: '(?:pfändung|vermögenswirks?(?:ame|\\.)? ?(?:leistung(?:en)?|leist\\.?)?|vwl|vl-?(?:sparen|überweisung)|(?:arbeitgeber)?darlehen|vorschuss|abschlag|entgeltumwandlung|gehaltsumwandlung|direktversicherung|pensionskasse|betriebl(?:iche|\\.)? ?altersv(?:ersorgung|ors\\.?)?|bav|jobticket|gewerkschaft(?:sbeitrag)?|unterhalt|priv(?:ate|\\.)? ?kv|dienstrad|jobrad)(?: überweisung)?', value: AMOUNT, withLabel: true },
  bank: { name: 'Bank account', labels: 'iban|bic|konto(?:[- ]?(?:nr\\.?|nummer))?|blz|bankverbindung', value: /^(?=.*[\d\p{Lu}])[\p{Lu}\d][\p{Lu}\d ]{4,}$/u },
  net: { name: 'Net pay', labels: 'netto(?:[- ]?(?:verdienst|entgelt|lohn|gehalt|bezüge|betrag))?|gesetzl(?:iches|\\.)? netto|auszahlung(?:sbetrag)?|überweisung(?:sbetrag)?|auszuzahlender betrag', value: AMOUNT },
}

export interface UseCase {
  id: string
  name: string
  /** Hidden when the user picks this case. */
  redact: Field[]
  advice: string
  source: { name: string; url: string }
}

/** The advice was checked in December 2026. */
export const USE_CASES: UseCase[] = [
  {
    id: 'landlord',
    name: 'Landlord',
    redact: ['staffNumber', 'officialNumbers', 'birth', 'religion', 'churchTax', 'taxClass', 'children', 'allowance', 'insurer', 'insuranceKeys', 'entry', 'absence', 'taxes', 'social', 'deductions', 'bank'],
    advice: 'A landlord may see your name, employer and net pay. You may redact the rest. You only need to show a payslip shortly before you sign.',
    source: { name: 'Data protection authorities (DSK)', url: 'https://www.datenschutzkonferenz-online.de/media/oh/OH_Einholung_von_Selbstauskuenften_Mietinteressenten_V2.pdf' },
  },
  {
    id: 'loan',
    name: 'Loan',
    redact: [],
    advice: 'Best send the original. Loan portals such as CHECK24 say never to redact. Ask your bank first if you want to hide something, for example your religion or sick days.',
    source: { name: 'CHECK24', url: 'https://www.check24.de/kredit/sofortkredit/ratgeber/bewilligung-personenabhaengig' },
  },
  {
    id: 'wohngeld',
    name: 'Housing benefit (Wohngeld)',
    redact: ['staffNumber', 'religion', 'children', 'allowance', 'insurer', 'insuranceKeys', 'absence'],
    advice: 'Name, employer, month, gross pay, wage tax and contributions must stay visible.',
    source: { name: 'gegen-hartz.de', url: 'https://www.gegen-hartz.de/news/wohngeld-behoerde-fordert-kontoauszuege-diese-angaben-darf-man-schwaerzen' },
  },
  {
    id: 'elterngeld',
    name: 'Parental allowance (Elterngeld)',
    redact: [],
    advice: 'Best send the original. The office calculates with your tax class, child allowances, church tax and contributions.',
    source: { name: 'Section 2c BEEG', url: 'https://www.gesetze-im-internet.de/beeg/__2c.html' },
  },
  {
    id: 'employer',
    name: 'New employer',
    redact: ['staffNumber', 'officialNumbers', 'birth', 'religion', 'churchTax', 'taxClass', 'children', 'allowance', 'insurer', 'insuranceKeys', 'entry', 'absence', 'taxes', 'social', 'deductions', 'bank', 'net'],
    advice: 'Only gross pay stays visible. You do not have to offer a payslip. An EU directive bans questions about your past pay, but Germany has not passed its law yet.',
    source: { name: 'IHK Mittlerer Niederrhein', url: 'https://mittlerer-niederrhein.ihk.de/themen/recht-steuern/recht-von-a-bis-z/entgelttransparenzgesetz-2026' },
  },
]

interface Label { field: Field; tokens: Token[]; box: Rect }

const TITLE = /(?:entgelt|gehalts?|lohn|verdienst|bezüge|brutto[-/ ]*netto)[- ]?(?:abrechnung|nachweis|bescheinigung|mitteilung)|abrechnung der brutto|lohn- und gehaltsabrechnung/iu
const union = (tokens: Token[]): Rect => [
  Math.min(...tokens.map((t) => t.box[0])), Math.min(...tokens.map((t) => t.box[1])), Math.max(...tokens.map((t) => t.box[2])), Math.max(...tokens.map((t) => t.box[3])),
]
const sameRow = (a: Rect, b: Rect) => Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.5 * Math.min(a[3] - a[1], b[3] - b[1])
const gapX = (a: Rect, b: Rect) => Math.max(a[0] - b[2], b[0] - a[2], 0)
/** A sign, unit or currency that stands apart from its number. */
const isUnit = (t: Token) => /^[-+%€]$|^EUR$/.test(t.text)
/** Fields whose value can have several words or groups of digits. */
const LONG: Field[] = ['insurer', 'officialNumbers', 'bank']
const bare = (text: string) => text.replace(/^[:|]+|[:;|*]+$/g, '')

export interface Payslip { fields: Partial<Record<Field, number[]>> }

/** What to redact for a use case. Keeps everything that the user picked outside the payslip fields. */
export function preset({ fields }: Payslip, hidden: number[], redact: Field[]): number[] {
  const known = new Set(Object.values(fields).flat())
  return [...hidden.filter((id) => !known.has(id)), ...redact.flatMap((field) => fields[field] ?? [])]
}

/** Returns the fields with the ids of their values, or undefined when the document is not a German payslip. */
export function readPayslip(all: Token[]): Payslip | undefined {
  const tokens = all.filter((t) => t.kind !== 'drawn')
  const rows = [...Map.groupBy(tokens, (t) => t.line).values()].map((line) => {
    let text = ''
    const starts = line.map((t) => {
      const start = text.length
      text += `${t.text} `
      return start
    })
    /** The tokens that a part of the text touches. */
    const cut = (from: number, to: number) => line.filter((t, i) => starts[i] < to && starts[i] + t.text.length > from)
    return { text, cut }
  })

  const labels: Label[] = []
  const found = new Map<Field, Set<Token>>()
  const add = (field: Field, values: Token[]) => values.forEach((t) => found.set(field, (found.get(field) ?? new Set()).add(t)))
  const entries = Object.entries(FIELDS) as [Field, Rule][]

  for (const { text, cut } of rows) {
    for (const [field, { labels: words, pattern }] of entries) {
      for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\d-])(?:${words})(?![\\p{L}\\d])`, 'giu'))) {
        const parts = cut(match.index, match.index + match[0].trimEnd().length)
        // "Kirchensteuer" is also part of a longer label, and the longer one wins.
        const rival = labels.find((l) => l.tokens.some((t) => parts.includes(t)))
        if (rival && rival.tokens.length >= parts.length) continue
        if (rival) labels.splice(labels.indexOf(rival), 1)
        labels.push({ field, tokens: parts, box: union(parts) })
      }
      // "Krankenkasse" says nothing without the name, and it is also the label of the field.
      if (pattern) for (const match of text.matchAll(pattern)) add(field, cut(match.index, match.index + match[0].length).filter((t) => t.text !== 'Krankenkasse'))
    }
  }

  const kinds = new Set(labels.map((l) => l.field)).size
  if (kinds < (rows.some(({ text }) => TITLE.test(text)) ? 4 : 7)) return undefined

  const isLabel = new Set(labels.flatMap((l) => l.tokens))
  const pages = Map.groupBy(tokens, (t) => t.page)
  for (const label of labels) {
    const { value, withLabel } = FIELDS[label.field]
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
    const isLong = LONG.includes(label.field)
    for (const first of [...values]) {
      for (const t of page.filter((t) => t.line === first.line && t.id > first.id)) {
        if (!isUnit(t) && !(isLong && fits(t))) break
        values.push(t)
        if (!isLong) break
      }
    }
    if (values.length) add(label.field, withLabel ? [...label.tokens, ...values] : values)
  }
  for (const t of tokens) if (t.kind === 'iban') add('bank', [t])
  for (const [field, { everywhere }] of entries) {
    if (!everywhere) continue
    const core = (t: Token) => t.text.replace(/[^\p{L}\d]/gu, '') // the address can have *00417*
    const values = new Set([...(found.get(field) ?? [])].map(core).filter((text) => text.replace(/\D/g, '').length >= 4))
    add(field, tokens.filter((t) => values.has(core(t))))
  }
  return { fields: Object.fromEntries([...found].map(([field, set]) => [field, [...set].map((t) => t.id)])) }
}
