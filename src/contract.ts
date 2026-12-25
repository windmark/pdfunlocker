import type { Token } from './details'
import { BANK, DATE, findFields, isText, LOAN, toFields, toRows, type DocumentType, type Row, type Rule } from './fields'

const TITLE = /(?<!\p{L})(?:arbeits|anstellungs|dienst)vertrag(?!\p{L})|(?<!\p{L})employment (?:contract|agreement)(?!\p{L})/iu
const START = /beginn|dauer|befrist|probezeit|probation|start|(?<!neben)tätigkeit|aufgabe|position|einstellung|(?<!\p{L})term(?!\p{L})/iu
const PAY = /vergütung|gehalt|entgelt|lohn(?!fortz)|bezüge|remuneration|salary|compensation/iu
const NOT_PAY = /fortzahlung|umwandlung|krank|abtretung|pfändung|überstunden|mehrarbeit|freistellung/i

const FIELDS: Record<string, Rule> = {
  birth: { name: 'Date of birth', labels: 'geburts(?:datum|tag)|geb\\.?(?: am)?|geboren(?: am)?', value: DATE },
  bank: BANK,
}
const names = { start: 'Job, start, probation and end', pay: 'Pay', other: 'All other sections', address: 'Addresses', birth: FIELDS.birth.name, bank: BANK.name }

/** Splits the contract at "§ 1", "§ 2" or "1.", "2.". The numbers must count up, so "§ 622 BGB" in the text is not a section. */
function sections(rows: Row[]) {
  const split = (pattern: RegExp) => {
    const found: { title: string; rows: Row[] }[] = []
    rows.forEach((row, i) => {
      const match = pattern.exec(row.text)
      if (match && Number(match[1]) === found.length + 1) {
        // Some contracts print the title below the number.
        const title = match[2].trim() || rows[i + 1]?.text || ''
        found.push({ title, rows: [] })
      } else found.at(-1)?.rows.push(row)
    })
    return found
  }
  const paragraphs = split(/^§ ?(\d{1,2})[.:]?(?: |$)(.{0,80})$/)
  return paragraphs.length >= 3 ? paragraphs : split(/^(\d{1,2})\.? (\p{Lu}[^.]{2,70})$/u)
}

export const contract: DocumentType = {
  id: 'contract',
  name: 'Employment contract',
  question: 'Who gets the contract?',
  fieldNames: names,
  useCases: [
    {
      id: 'landlord',
      name: 'Landlord',
      redact: ['other', 'address', 'birth', 'bank'],
      advice: 'Employer, job, start, probation, end and pay stay visible. Payslips are normally enough. If a landlord asks for the contract too, only points such as a fixed term or probation matter.',
      source: { name: 'gegen-hartz.de', url: 'https://www.gegen-hartz.de/?p=209237' },
    },
    LOAN,
  ],
  read(all, force) {
    const tokens = all.filter(isText)
    const rows = toRows(tokens)
    const parts = sections(rows)
    const first = rows.filter((r) => r.page === 0).slice(0, 12)
    if (!force && !(first.some(({ text }) => TITLE.test(text)) && parts.length >= 3)) return undefined

    const found: Record<string, Token[]> = { start: [], pay: [], other: [], address: tokens.filter((t) => t.kind === 'address') }
    for (const { title, rows } of parts) {
      const id = NOT_PAY.test(title) ? 'other' : PAY.test(title) ? 'pay' : START.test(title) ? 'start' : 'other'
      // The date and the names at the end are not part of the last section.
      const end = rows.findIndex(({ text }) => /^(?:ort, ?datum|\S+, (?:den |am )?\d{1,2}\.)|unterschrift/i.test(text))
      found[id].push(...rows.slice(0, end < 0 ? undefined : end).flatMap((r) => r.tokens).filter((t) => t.kind !== 'address'))
    }
    const byId = new Map(tokens.map((t) => [t.id, t]))
    for (const [id, { ids }] of Object.entries(findFields(tokens, FIELDS)!)) found[id] = ids.map((i) => byId.get(i)!)
    const other = new Set(found.other)
    for (const id of ['birth', 'bank']) found[id] = (found[id] ?? []).filter((t) => !other.has(t))
    return { fields: toFields(names, found) }
  },
}
