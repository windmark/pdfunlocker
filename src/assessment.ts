import type { Token } from './details'
import { AMOUNT, BANK, boxOf, DATE, DSK, findFields, isText, LOAN, toFields, toRows, type DocumentType, type Rule } from './fields'

const TITLE = /(?<!\p{L})(?:einkommensteuer-?bescheid|steuerbescheid|bescheid (?:für \d{4} )?über (?:die )?einkommensteuer|bescheid für \d{4} über)/iu

const FIELDS: Record<string, Rule> = {
  taxNumbers: { name: 'Tax numbers', labels: 'steuer-?(?:nr\\.?|nummer)|st\\.?-?nr\\.?|id(?:ent)?(?:ifikations)?-?(?:nr\\.?|nummer)|steuer-?id(?:entifikationsnummer)?|aktenzeichen', value: /^\d[\d/ ]*$/, pattern: /(?<![\d/])\d{2,3}\/\d{3,4}\/\d{4,5}(?![\d/])|(?<!\d)\d{2} \d{3} \d{3} \d{3}(?!\d)/g, long: true, everywhere: true },
  birth: { name: 'Date of birth', labels: 'geburts(?:datum|tag)|geb\\.?(?: am)?|geboren(?: am)?', value: DATE },
  religion: { name: 'Religion', labels: 'religion(?:szugehörigkeit)?|konfession', value: /^\p{L}[\p{L}./-]+$/u, pattern: /(?<!\p{L})(?:römisch-katholisch\p{L}*|rk|evangelisch\p{L}*|ev|alt-?katholisch\p{L}*|israelitisch\p{L}*|jüdisch\p{L}*)(?!\p{L})/giu },
  bank: BANK,
  amounts: { name: 'Income and tax', labels: 'zu versteuerndes einkommen|gesamtbetrag der einkünfte|summe der einkünfte|einkünfte(?: aus nichtselbständiger arbeit)?|einkommen|bruttoarbeitslohn|festzusetzende einkommensteuer|festgesetzt(?: werden)?', value: AMOUNT },
}

/** Whole rows, because the text of the row already tells something private. */
const ROWS: Record<string, [name: string, pattern: RegExp]> = {
  churchTax: ['Church tax', /kirchensteuer|kirchgeld|kirchenst\./i],
  deductions: ['Donations, health costs and other deductions', /spenden|zuwendungen|mitgliedsbeitr|außergewöhnliche|zumutbare belastung|krankheit|krankenvers|pflege|behinder|hinterblieben|unterhalt|kinderbetreuung|kinderfreib|freibeträge für kind|kindergeld|alleinerziehend|entlastungsbetrag|versorgung|altersvorsorge|vorsorgeaufwendungen|sonderausgaben|haushaltsnah|handwerkerleistung|steuerermäßigung/i],
  otherIncome: ['Capital, rental and other income', /kapitalvermögen|kapitalertr|vermietung|gewerbebetrieb|selbständiger arbeit(?<!nichtselbständiger arbeit)|sonstige einkünfte|renten?(?!\p{L})|elterngeld|progressionsvorbehalt|lohnersatz|verlust/iu],
}
/** The columns of a joint assessment. Nobody can tell from the text which one is the user. */
const COLUMNS: Record<string, [name: string, pattern: RegExp]> = {
  first: ['Column of husband or person A', /(?<!\p{L})(?:ehemann|(?:person|ehegatte) a|steuerpflichtiger?)(?!\p{L})/iu],
  second: ['Column of wife or person B', /(?<!\p{L})(?:ehefrau|(?:person|ehegatte) b|lebenspartner(?:in)?)(?!\p{L})/iu],
}

const names = Object.fromEntries([...Object.entries(FIELDS).map(([id, { name }]) => [id, name]), ...Object.entries({ ...ROWS, ...COLUMNS }).map(([id, [name]]) => [id, name]), ['notes', 'Explanations']])

export const assessment: DocumentType = {
  id: 'assessment',
  name: 'Tax assessment',
  question: 'Who gets the tax assessment?',
  fieldNames: names,
  useCases: [
    {
      id: 'landlord',
      name: 'Landlord',
      redact: ['taxNumbers', 'birth', 'religion', 'churchTax', 'bank', 'deductions', 'otherIncome', 'notes'],
      advice: 'Name, year and total income stay visible. A landlord may ask for proof of income only shortly before you sign, and you may redact the rest. For a joint assessment, also pick the column of your partner.',
      source: DSK,
    },
    LOAN,
  ],
  read(all, force) {
    const tokens = all.filter(isText)
    const rows = toRows(tokens)
    if (!force && !rows.some(({ text }) => TITLE.test(text))) return undefined
    const labelled = findFields(tokens, FIELDS, (labels) => force || labels >= 2)
    if (!labelled) return undefined

    const byId = new Map(tokens.map((t) => [t.id, t]))
    const found: Record<string, Token[]> = {}
    for (const [id, { ids }] of Object.entries(labelled)) found[id] = ids.map((i) => byId.get(i)!)
    for (const [id, [, pattern]] of Object.entries(ROWS)) found[id] = rows.filter(({ text }) => pattern.test(text) && !TITLE.test(text)).flatMap((r) => r.tokens)

    // Church tax is often a column next to the income tax, so its amounts are in the rows below.
    for (const [i, row] of rows.entries()) {
      const match = /kirchensteuer|kirchenst\./i.exec(row.text)
      if (!match || !/einkommensteuer|solidarit|insgesamt/i.test(row.text) || TITLE.test(row.text)) continue
      const title = boxOf(row.cut(match.index, match.index + match[0].length))
      for (const below of rows.slice(i + 1).filter((r) => r.page === row.page)) {
        const cell = below.tokens.filter((t) => t.box[0] < title[2] && t.box[2] > title[0])
        if (!cell.every((t) => AMOUNT.test(t.text))) break // the next table or a text
        found.churchTax.push(...cell)
      }
      const others = new Set(row.tokens.filter((t) => t.box[0] >= title[2] || t.box[2] <= title[0]))
      found.churchTax = found.churchTax.filter((t) => !others.has(t))
    }

    // The amounts below a column title, up to the next title.
    let columns: { id: string; right: number }[] = []
    let page = -1
    for (const row of rows) {
      const titles = Object.entries(COLUMNS).flatMap(([id, [, pattern]]) => {
        const m = pattern.exec(row.text)
        return m ? [{ id, right: Math.max(...row.cut(m.index, m.index + m[0].length).map((t) => t.box[2])) }] : []
      })
      if (titles.length === 2) {
        columns = titles
        page = row.page
      } else if (row.page === page) {
        const width = Math.abs(columns[0].right - columns[1].right)
        for (const t of row.tokens) {
          const column = columns.find(({ right }) => Math.abs(t.box[2] - right) < width * 0.35)
          if (column && AMOUNT.test(t.text)) (found[column.id] ??= []).push(t)
        }
      }
    }

    // The office explains here what it changed and why, for example about health costs.
    let inNotes = false
    for (const { text, tokens } of rows) {
      if (/^(?:rechtsbehelfsbelehrung|besteuerungsgrundlagen|berechnung|festsetzung|abrechnung)/i.test(text)) inNotes = false
      if (inNotes) (found.notes ??= []).push(...tokens)
      if (/^erläuterungen/i.test(text)) inNotes = true
    }
    return { fields: toFields(names, found) }
  },
}
