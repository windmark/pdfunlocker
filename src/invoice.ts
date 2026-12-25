import type { Token } from './details'
import { BANK, findFields, isText, toFields, toLines, toRows, type DocumentType, type Row } from './fields'

const TITLE = /(?<!\p{L})(?:angebot|rechnung|kostenvoranschlag|auftragsbestätigung|gutschrift|offerte|quote|quotation|invoice)(?!\p{L})/iu
const TOTAL = /(?<!\p{L})(?:gesamt(?:betrag|summe|preis)?|(?:zwischen|end|netto)?summe|(?:netto|brutto|rechnungs|angebots)betrag|mwst\.?|mehrwertsteuer|ust\.?|umsatzsteuer|zu zahlen|total|subtotal|vat|amount due)(?!\p{L})/iu
const COMPANY = /(?<!\p{L})(?:gmbh|mbh|ag|kg|ohg|ug|gbr|e\. ?k\.|se|ltd\.?|inc\.?|ab)(?!\p{L})/iu
/** What only the company prints about itself. */
const IMPRINT = /(?<!\p{L})(?:ust-?id(?:nr)?|ust\.?-?id\.?-?nr|umsatzsteuer-?id\p{L}*|hrb|hra|handelsregister|amtsgericht|registergericht|geschäftsführer(?:in)?|inhaber(?:in)?|steuer-?(?:nr|nummer)|st\.?-?nr|www\.|https?:)/iu
const CITY = /^\s*(?:D-)?\d{5} \p{Lu}/u
const OWN_WORDS = /^(?:herrn?|frau|familie|firma|und|dr\.?|prof\.?|an|z\.?hd\.?)$/iu

/** The lines of an address in a letter: the one with the postcode and those right above it. */
function addressAt(lines: Row[], city: Row): Row[] {
  const height = city.box[3] - city.box[1]
  const address = [city]
  for (;;) {
    const top = address[0]
    const above = lines.find((l) => l !== top && l.page === top.page && Math.abs(l.box[0] - top.box[0]) < height && top.box[1] - l.box[3] < height && l.box[1] < top.box[1] && !address.includes(l) && top.box[1] - l.box[1] < height * 2.2)
    if (!above || address.length > 5 || TITLE.test(above.text) || /\d,\d{2}/.test(above.text)) return address
    address.unshift(above)
  }
}

const names = {
  customer: 'Customer name and address',
  numbers: 'Customer and document numbers',
  contact: 'Contact person, email and phone',
  bank: BANK.name,
  company: 'Company',
  pictures: 'Logos and pictures',
}
const customer = ['customer', 'numbers', 'contact', 'bank']

/** Quotes and invoices, for example to ask others if a price is fair. */
export const invoice: DocumentType = {
  id: 'invoice',
  name: 'Quote or invoice',
  question: 'What should others see?',
  fieldNames: names,
  useCases: [
    { id: 'share', name: 'Prices and company', redact: customer, advice: 'Good for asking others about a price. Prices, products and the company stay visible. Check drawings and free text for your name and address.' },
    { id: 'anonymous', name: 'Only the prices', redact: [...customer, 'company', 'pictures'], advice: 'Also hides the company with its logo. Product names stay visible, and own names for a service can still give the company away.' },
  ],
  read(all, force) {
    const tokens = all.filter(isText)
    const lines = toLines(tokens)
    const amounts = tokens.filter((t) => t.kind === 'amount').length
    if (!force && !(lines.some(({ text }) => TITLE.test(text)) && lines.some(({ text }) => TOTAL.test(text)) && amounts >= 2)) return undefined

    const own = new Set<Token>()
    const company = new Set<Token>()
    for (const city of lines.filter((l) => CITY.test(l.text))) {
      const address = addressAt(lines, city)
      // One line alone is the letterhead or a place in the text.
      const isCompany = address.length < 2 || address.some(({ text }) => COMPANY.test(text) || IMPRINT.test(text))
      address.forEach((l) => l.tokens.forEach((t) => (isCompany ? company : own).add(t)))
    }
    // The name and the street also stand in the greeting, the subject and the terms.
    const street = [...own].filter((t) => t.kind === 'address').map((t) => t.text)
    const words = new Set([...own].filter((t) => t.kind !== 'address').flatMap((t) => t.text.split(/[\s,]+/)).filter((w) => /^\p{Lu}\p{Ll}{2,}/u.test(w) && !OWN_WORDS.test(w)))
    const isOwn = (t: Token) => street.includes(t.text) || t.text.split(/[\s,.:;]+/).some((w) => words.has(w))

    for (const line of [...lines, ...toRows(tokens)]) {
      const legal = COMPANY.exec(line.text)
      if (IMPRINT.test(line.text) && line.text.length < 200) {
        line.tokens.forEach((t) => company.add(t))
        // A web address can continue on the next line.
        if (line.text.endsWith('- ')) company.add(tokens[tokens.indexOf(line.tokens.at(-1)!) + 1] ?? line.tokens[0])
      }
      // The words with a capital letter before "GmbH" are the name.
      else if (legal) {
        const before = /(?:[\p{Lu}\d&][\p{L}\d&.+'-]*(?: (?:und|&|\+))? )*$/u.exec(line.text.slice(0, legal.index))![0]
        line.cut(legal.index - before.length, legal.index + legal[0].length).forEach((t) => company.add(t))
      }
    }
    const brand = new Set([...company].flatMap((t) => (COMPANY.test(t.text) ? [] : lines.filter((l) => l.tokens.includes(t) && COMPANY.test(l.text)).length ? [t.text] : [])).filter((text) => /^\p{Lu}[\p{L}&-]{3,}$/u.test(text)))

    const bank = new Set(findFields(tokens, { bank: BANK })!.bank?.ids)
    const found: Record<keyof typeof names, Token[]> = { customer: [], numbers: [], contact: [], bank: [], company: [], pictures: all.filter((t) => t.kind === 'picture') }
    for (const t of tokens) {
      if (own.has(t) || isOwn(t)) found.customer.push(t)
      else if (bank.has(t.id)) found.bank.push(t)
      else if (t.kind === 'contact') found.contact.push(t)
      else if (t.kind === 'number') found.numbers.push(t)
      else if (company.has(t) || t.kind === 'address' || brand.has(t.text)) found.company.push(t)
      else if (t.kind === 'name') found.contact.push(t)
    }
    return { fields: toFields(names, found) }
  },
}
