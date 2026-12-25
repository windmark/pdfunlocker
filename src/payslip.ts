import { AMOUNT, BANK, DATE, DSK, findFields, LOAN, toLines, type DocumentType, type Rule, type UseCase } from './fields'

const INSURERS = 'AOK|TK|Techniker|BARMER|DAK|IKK|KKH|[\\p{L}]*BKK|SBK|hkk|HEK|KNAPPSCHAFT|mhplus'

export const FIELDS: Record<string, Rule> = {
  staffNumber: { name: 'Staff number', labels: 'pers(?:onal|\\.)?[- ]?(?:nr\\.?|nummer)|mitarbeiter[- ]?(?:nr\\.?|nummer)|kostenstelle|abteilung|arbeitgeber[- ]?(?:nr\\.?|nummer)|betriebsnummer|stammnummer', value: /^(?=.*\d)[\p{L}\d./-]+$/u, everywhere: true },
  officialNumbers: { name: 'Social security and tax ID', labels: 'sv[- ]?(?:nr\\.?|nummer)|(?:sozial|renten)?versicherungs[- ]?(?:nr\\.?|nummer)|steuer[- ]?(?:id(?:ent)?(?:[- ]?nr\\.?)?|identifikationsnummer)|idnr\\.?|steuer-idnr\\.?', value: /^[\d\p{Lu}/ ]*\d[\d\p{Lu}/ ]*$/u, pattern: /(?<![\p{L}\d])\d{2} ?\d{6} ?\p{Lu} ?\d{3}(?![\p{L}\d])/gu, long: true, everywhere: true },
  birth: { name: 'Date of birth', labels: 'geburts(?:datum|tag)|geb\\.?[- ]?(?:datum|dat\\.?|am)|geboren(?: am)?', value: DATE, everywhere: true },
  religion: { name: 'Religion', labels: 'konf(?:ession|\\.)?|religion(?:szugehörigkeit)?|kirchensteuermerkmal|ki(?:rchen)?st\\.?-?merkmal|rel\\.', value: /^(?:rk|rom|ev|ak|lt|rf|fr|fa|fb|fg|fm|fs|ib|il|is|iw|jd|jh|vd|keine|ohne|römisch-katholisch|evangelisch|katholisch|-+)(?:[/ ,-]+(?:rk|ev|ak|lt|rf|is|vd|-+))?$/iu },
  churchTax: { name: 'Church tax', labels: 'kirchensteuer|kist\\.?|ki\\.?-?steuer', value: AMOUNT },
  taxClass: { name: 'Tax class', labels: 'st\\.? ?-?kl\\.?|steuerkl(?:asse|\\.)|stkl\\.?|lst-?klasse|faktor', value: /^(?:[1-6]|I{1,3}|IV|VI?)(?:[/,.]\d+)?$|^0,\d{3}$/ },
  children: { name: 'Child allowances', labels: 'ki\\.? ?-?fr(?:ei)?b(?:e?tr)?(?:ä?ge?)?\\.?|kinder(?:freibetr[aä]ge?|frb\\.?)?|kfb|zkf|kind\\.?-?frei\\.?', value: /^\d{1,2}(?:[.,]\d)?$/ },
  allowance: { name: 'Tax allowances', labels: 'freibetrag|freibetr\\.?|st\\.?-?freib\\.?|steuerfreibetrag|hinzurechnung(?:sbetrag)?', value: AMOUNT },
  insurer: { name: 'Health insurer', long: true, labels: 'krankenkasse|kk[- ]?(?:name|%)', value: /^(?!\d+$)[\p{L}\d.&-]+$|^\d{2},\d{2}$/u, pattern: new RegExp(`(?<![\\p{L}])(?:${INSURERS})(?![\\p{L}])(?: (?:Krankenkasse|Gesundheit|Plus|Bayern|Nordost|NordWest|Hessen|Sachsen|classic|Südwest|die|Die|\\p{Lu}\\p{L}+))*`, 'gu') },
  insuranceKeys: { name: 'Contribution keys', labels: 'pgrs\\.?|bgrs\\.?|personengruppe(?:nschlüssel)?|beitragsgruppe(?:nschlüssel)?|bgr\\.?-?schl\\.?|midijob|übergangsbereich', value: /^(?:\d{3,4}|\d(?: \d){3}|j|n|ja|nein)$/i },
  entry: { name: 'Start of employment', labels: 'eintritt(?:sdatum)?|austritt(?:sdatum)?|beschäftigt seit|betriebszugehörigkeit', value: DATE },
  absence: { name: 'Vacation and sick days', labels: '(?:vj |rest)?url(?:aub)?s?\\.? ?(?:üb\\.?|anspr(?:uch)?\\.?|tg\\.? ?gen\\.?|tage?|std\\.?|genommen)?|resturlaub|krank(?:h(?:eit)?)?\\.? ?(?:tg\\.?|tage?|std\\.?)?|fehlz(?:eiten)?\\.? ?(?:tg\\.?|tage?|std\\.?)?', value: /^\d{1,3}(?:,\d{1,2})?$/ },
  taxes: { name: 'Wage tax and solidarity surcharge', labels: 'lohnsteuer|lst\\.?|solidaritätszuschlag|solz\\.?|soli\\.?|solid\\.?-?zuschlag|steuerrechtl(?:iche|\\.) abzüge|summe steuern', value: AMOUNT },
  social: { name: 'Social insurance contributions', labels: '(?:kranken|renten|arbeitslosen|pflege)versicherung|(?:kv|rv|av|pv)(?:-beitrag|-an|-anteil)?|(?:kv|rv|av|pv)-?beitrag|sv-rechtl(?:iche|\\.) abzüge', value: AMOUNT },
  deductions: { name: 'Personal deductions', labels: '(?:pfändung|vermögenswirks?(?:ame|\\.)? ?(?:leistung(?:en)?|leist\\.?)?|vwl|vl-?(?:sparen|überweisung)|(?:arbeitgeber)?darlehen|vorschuss|abschlag|entgeltumwandlung|gehaltsumwandlung|direktversicherung|pensionskasse|betriebl(?:iche|\\.)? ?altersv(?:ersorgung|ors\\.?)?|bav|jobticket|gewerkschaft(?:sbeitrag)?|unterhalt|priv(?:ate|\\.)? ?kv|dienstrad|jobrad)(?: überweisung)?', value: AMOUNT, withLabel: true },
  bank: BANK,
  net: { name: 'Net pay', labels: 'netto(?:[- ]?(?:verdienst|entgelt|lohn|gehalt|bezüge|betrag))?|gesetzl(?:iches|\\.)? netto|auszahlung(?:sbetrag)?|überweisung(?:sbetrag)?|auszuzahlender betrag', value: AMOUNT },
}

const useCases: UseCase[] = [
  {
    id: 'landlord',
    name: 'Landlord',
    redact: ['staffNumber', 'officialNumbers', 'birth', 'religion', 'churchTax', 'taxClass', 'children', 'allowance', 'insurer', 'insuranceKeys', 'entry', 'absence', 'taxes', 'social', 'deductions', 'bank'],
    advice: 'A landlord may see your name, employer and net pay. You may redact the rest. You only need to show a payslip shortly before you sign.',
    source: DSK,
  },
  LOAN,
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

const TITLE = /(?:entgelt|gehalts?|lohn|verdienst|bezüge|brutto[-/ ]*netto)[- ]?(?:abrechnung|nachweis|bescheinigung|mitteilung)|abrechnung der brutto|lohn- und gehaltsabrechnung/iu

export const payslip: DocumentType = {
  id: 'payslip',
  name: 'German payslip',
  question: 'Who gets the payslip?',
  fieldNames: Object.fromEntries(Object.entries(FIELDS).map(([id, { name }]) => [id, name])),
  useCases,
  read(tokens, force) {
    const hasTitle = toLines(tokens).some(({ text }) => TITLE.test(text))
    const fields = findFields(tokens, FIELDS, (labels) => force || labels >= (hasTitle ? 4 : 7))
    return fields && { fields }
  },
}
