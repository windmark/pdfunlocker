import type { Token } from './details'
import { boxOf, isText, LOAN, toFields, toRows, type DocumentType, type Row } from './fields'

const TITLE = /(?<!\p{L})(?:konto-?auszug|kontoauszüge|umsatz(?:übersicht|anzeige|liste)|kontoumsätze|account statement|statement of account)(?!\p{L})/iu
const BALANCE = /kontostand|saldo|(?<!\p{L})(?:dispo\p{L}*|(?:eingeräumte )?überziehung\p{L}*|verfügbarer betrag|(?:zwischen|umsatz)?summe|übertrag (?:auf|von|vom) (?:blatt|seite)|(?:opening|closing) balance)(?!\p{L})/iu
const AMOUNT = /(?<![\d.,])(?:[-+−] ?)?\d{1,3}(?:\.?\d{3})*,\d{2}(?!\d)(?: ?(?:€|EUR))?(?: ?(?:[-+−]|[SH](?!\p{L})))?/gu
/** Often a number or the name of the bank stands before the date. */
const STARTS_WITH_DATE = /^(?:\d{1,4} )?\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})?(?!\d)/
const SALARY = /(?<!\p{L})(?:lohn|gehalt|gehälter|bezüge|besoldung|arbeitsentgelt|salary|lohn\/gehalt|gehalt\/rente|(?:lohn|gehalts)(?:zahlung|abrechnung|gutschrift|eingang)|verdienstabrechnung|\p{L}+gehalt)(?!\p{L})/iu
/** Article 9 GDPR: politics, unions, religion and health. Only the words themselves are redacted, so the booking can still be understood. */
const SENSITIVE = /(?<!\p{L})(?:CDU|CSU|SPD|FDP|AfD|BSW|Bündnis 90\/Die Grünen|Die Grünen|Die Linke|Volt Deutschland|ver\.?di|IG ?(?:Metall|BCE|BAU)|GEW|NGG|EVG|Marburger Bund|DGB|(?:\p{L}+)?gewerkschaft|(?:\p{L}+)?(?:kirche|kirchengemeinde|pfarramt|diözese|bistum|gemeinde e\.?v\.?)|moschee|synagoge|DITIB|(?:\p{L}+)?(?:apotheke|klinik|klinikum|krankenhaus|arztpraxis|zahnarzt\p{L}*|praxis|sanitätshaus|labor)|dr\. med\.(?: dent\.)?(?: \p{Lu}\p{L}+){0,2}|psycho\p{L}+)(?!\p{L})/giu

type Direction = 'in' | 'out'
interface Booking { rows: Row[]; amounts: { text: string; tokens: Token[] }[] }

const amountsOf = (row: Row) => [...row.text.matchAll(AMOUNT)].map((m) => ({ text: m[0].trim(), tokens: row.cut(m.index, m.index + m[0].length) }))

const names = {
  salary: 'Salary',
  income: 'Other income',
  expenses: 'Expenses',
  sensitive: 'Party, union, religion, health',
  balance: 'Balances and overdraft',
  bank: 'Account and reference numbers',
  address: 'Your address',
}

export const statement: DocumentType = {
  id: 'statement',
  name: 'Bank statement',
  question: 'Who gets the statement?',
  fieldNames: names,
  useCases: [
    {
      id: 'landlord',
      name: 'Landlord',
      redact: ['income', 'expenses', 'balance', 'bank', 'address'],
      advice: 'Only your salary stays visible. A landlord may see your income, but not your other bookings or your balance.',
      source: { name: 'ARAG', url: 'https://www.arag.de/rechtsschutzversicherung/mietrechtsschutz/rechte-wohnungssuche-bewerbung/' },
    },
    {
      id: 'jobcenter',
      name: 'Jobcenter',
      redact: ['sensitive'],
      advice: 'Income must stay visible. Of an expense, you may only redact words about politics, unions, religion, origin, health or sex life. It must stay clear what kind of expense it is.',
      source: { name: 'Federal Employment Agency', url: 'https://www.arbeitsagentur.de/grundsicherung/ausfuellhinweise' },
    },
    LOAN,
  ],
  read(all, force) {
    const tokens = all.filter(isText)
    const rows = toRows(tokens)
    const bookings: Booking[] = []
    const balances: Token[] = []
    let open: Booking | undefined
    for (const row of rows) {
      const amounts = amountsOf(row)
      const last = open?.rows.at(-1)
      if (amounts.length && BALANCE.test(row.text)) {
        balances.push(...amounts.flatMap((a) => a.tokens))
        open = undefined
      } else if (amounts.length && STARTS_WITH_DATE.test(row.text)) bookings.push(open = { rows: [row], amounts })
      // The lines below a booking tell who paid and what for. A wide gap or a new page ends it.
      else if (open && last && row.page === last.page && row.box[1] - last.box[3] < (last.box[3] - last.box[1]) * 1.6) open.rows.push(row)
      else open = undefined
    }
    if (!force && !(rows.some(({ text }) => TITLE.test(text)) && bookings.length >= 2)) return undefined

    // Banks mark the direction with a sign, with S and H or with two columns.
    const isOut = (text: string) => /^[-−]|[-−S]$/.test(text)
    const hasSigns = bookings.some(({ amounts }) => isOut(amounts[0].text))
    const right = (ts: Token[]) => boxOf(ts)[2]
    const column = (pattern: RegExp) => {
      const header = rows.find(({ text }) => /soll|belastung|lastschrift|ausg[aä]ng/i.test(text) && /haben|gutschrift|eing[aä]ng/i.test(text) && !STARTS_WITH_DATE.test(text))
      const match = header && pattern.exec(header.text)
      return match ? right(header.cut(match.index, match.index + match[0].length)) : undefined
    }
    const out = column(/soll|belastung|lastschrift|ausg[aä]ng/i)
    const into = column(/haben|gutschrift|eing[aä]ng/i)
    function direction({ amounts: [{ text, tokens }] }: Booking): Direction | undefined {
      if (isOut(text)) return 'out'
      if (hasSigns || /^\+|[+H]$/.test(text)) return 'in'
      if (out === undefined || into === undefined) return undefined
      return Math.abs(right(tokens) - into) < Math.abs(right(tokens) - out) ? 'in' : 'out'
    }

    const found: Record<keyof typeof names, Token[]> = { salary: [], income: [], expenses: [], sensitive: [], balance: balances, bank: [], address: [] }
    const groups: number[][] = []
    const booked = new Set<Token>()
    for (const booking of bookings) {
      const way = direction(booking)
      const text = booking.rows.map((r) => r.text).join('')
      const own = booking.rows.flatMap((r) => r.tokens)
      own.forEach((t) => booked.add(t))
      groups.push(own.map((t) => t.id))
      const isSalary = way !== 'out' && SALARY.test(text)
      found[isSalary ? 'salary' : way === 'in' ? 'income' : 'expenses'].push(...own)
      // A second amount in the row is the balance after the booking.
      if (isSalary && booking.amounts.length > 1) found.balance.push(...booking.amounts.at(-1)!.tokens)
      if (way !== 'in') for (const row of booking.rows) for (const m of row.text.matchAll(SENSITIVE)) found.sensitive.push(...row.cut(m.index, m.index + m[0].length))
    }
    found.salary = found.salary.filter((t) => !found.balance.includes(t))
    // The salary can name the staff number. The number of the statement tells the month, so it stays.
    const title = new Set(rows.filter(({ text }) => TITLE.test(text)).flatMap((r) => r.tokens))
    found.bank.push(...found.salary.filter((t) => t.kind === 'iban' || t.kind === 'number'))
    for (const t of tokens) {
      if (booked.has(t)) continue
      if (t.kind === 'iban' || (t.kind === 'number' && !title.has(t))) found.bank.push(t)
      if (t.kind === 'address') found.address.push(t)
    }
    return { fields: toFields(names, found), groups }
  },
}
