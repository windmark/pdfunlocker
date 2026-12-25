import { expect, test } from 'vitest'
import { assessment } from './assessment'
import { contract } from './contract'
import { detect } from './documents'
import { isReplaced, placeCard, stampsFor } from './idcard'
import { invoice } from './invoice'
import { statement } from './statement'
import { draw, read } from './testing'

const QUOTE = `
Fensterbau Huber GmbH - Werkstr. 5 - 86199 Augsburg

Herrn
Max Mustermann                                   Kundennummer: 104711
Musterweg 12                                     Datum: 02.12.2026
86150 Augsburg

Angebot Nr. 2026-0815

Sehr geehrter Herr Mustermann,
für Ihr Haus Musterweg 12 bieten wir an:

Pos.  Beschreibung                         Menge   Preis
1     Kunststofffenster Uw 0,80 W/m²K      6       4.980,00 €
2     Montage                              1       1.200,00 €
Gesamtbetrag                                       6.180,00 €

Ihr Ansprechpartner: Herr Schuster, Tel. 0821 555123, info@huber-fenster.de
Fensterbau Huber GmbH  Amtsgericht Augsburg HRB 12345  IBAN DE89 3704 0044 0532 0130 00, BIC
COBADEFFXXX.`

test('a quote keeps prices and products, and tells the company from the customer', () => {
  const fields = read(invoice, QUOTE)!
  expect(fields.customer).toBe('Herrn Max Mustermann Musterweg 12 86150 Augsburg Mustermann Musterweg 12')
  expect(fields.numbers).toContain('104711')
  expect(fields.numbers).toContain('2026-0815')
  expect(fields.contact).toBe('Schuster 0821 555123 info@huber-fenster.de')
  expect(fields.bank).toBe('DE89 3704 0044 0532 0130 00 COBADEFFXXX.')
  expect(fields.company).toContain('Fensterbau Huber GmbH')
  expect(fields.company).toContain('86199 Augsburg')
  const all = Object.values(fields).join(' ')
  for (const word of ['Kunststofffenster', 'Montage', '4.980,00', '6.180,00', '02.12.2026']) expect(all).not.toContain(word)
})

const STATEMENT = `
Musterbank AG                 Kontoauszug 12/2026
Max Mustermann
Musterweg 12
86150 Augsburg                IBAN DE89 3704 0044 0532 0130 00

Kontostand am 30.11.2026                                 1.204,11
01.12.2026  Gehalt                                       3.202,37
            Muster GmbH
            Lohn/Gehalt 12/2026 Pers.Nr. 00417
02.12.2026  Lastschrift                                    -48,20
            Rathaus Apotheke Augsburg
03.12.2026  Gutschrift                                      50,00
            Oma Mustermann Geburtstag
04.12.2026  Dauerauftrag                                   -12,00
            IG Metall Mitgliedsbeitrag
05.12.2026  Lastschrift Lohnsteuerhilfe                    -90,00
Kontostand am 31.12.2026                                 4.306,28`

test('a bank statement splits into bookings, and only the salary is salary', () => {
  const fields = read(statement, STATEMENT)!
  expect(fields.salary).toBe('01.12.2026 Gehalt 3.202,37 Muster GmbH Lohn/Gehalt 12/2026 Pers.Nr. 00417')
  expect(fields.income).toBe('03.12.2026 Gutschrift 50,00 Oma Mustermann Geburtstag')
  expect(fields.expenses).toContain('Lohnsteuerhilfe')
  expect(fields.expenses).toContain('Rathaus Apotheke Augsburg')
  expect(fields.sensitive).toBe('Apotheke IG Metall')
  expect(fields.balance).toBe('1.204,11 4.306,28')
  expect(fields.bank).toBe('DE89 3704 0044 0532 0130 00 00417')
  expect(statement.read(draw(STATEMENT))!.groups).toHaveLength(5)
})

test('a bank statement can have two columns instead of signs, and a running balance', () => {
  const fields = read(statement, `
Kontoauszug Nr. 12
Datum       Text                       Soll      Haben     Saldo
01.12.      Gehalt Dezember                   3.202,37  4.406,48
02.12.      Miete                    900,00             3.506,48
03.12.      Erstattung Strom                     80,00  3.586,48`)!
  expect(fields.salary).toBe('01.12. Gehalt Dezember 3.202,37')
  expect(fields.balance).toBe('4.406,48')
  expect(fields.expenses).toBe('02.12. Miete 900,00 3.506,48')
  expect(fields.income).toBe('03.12. Erstattung Strom 80,00 3.586,48')
})

const ASSESSMENT = `
Finanzamt Augsburg-Stadt
Steuernummer 103/123/45678
Identifikationsnummer 12 345 678 901
Herrn Max Mustermann

Bescheid für 2025 über Einkommensteuer, Solidaritätszuschlag und Kirchensteuer

                                        Ehemann    Ehefrau    Insgesamt
Bruttoarbeitslohn                       84.000     51.000
Einkünfte aus nichtselbständiger Arbeit 82.770     49.770     132.540
Einkünfte aus Vermietung und Verpachtung  1.200                 1.200
Gesamtbetrag der Einkünfte                                    133.740
Spenden und Mitgliedsbeiträge                                     350
Außergewöhnliche Belastungen                                    2.100
zu versteuerndes Einkommen                                    121.290
Kirchensteuer römisch-katholisch                             1.812,40
Der Betrag wird überwiesen auf das Konto IBAN DE89 3704 0044 0532 0130 00
Erläuterungen zur Festsetzung
Die Krankheitskosten wurden anerkannt.
Rechtsbehelfsbelehrung
Sie können Einspruch einlegen.`

test('a tax assessment keeps the totals and hides private rows', () => {
  const fields = read(assessment, ASSESSMENT)!
  expect(fields.taxNumbers).toBe('103/123/45678 12 345 678 901')
  expect(fields.churchTax).toContain('1.812,40')
  expect(fields.religion).toBe('römisch-katholisch')
  expect(fields.deductions).toContain('Spenden und Mitgliedsbeiträge 350')
  expect(fields.otherIncome).toBe('Einkünfte aus Vermietung und Verpachtung 1.200 1.200')
  expect(fields.bank).toBe('DE89 3704 0044 0532 0130 00')
  expect(fields.notes).toBe('Die Krankheitskosten wurden anerkannt.')
  expect(fields.second).toBe('51.000 49.770')
  for (const id of assessment.useCases[0].redact) for (const kept of ['133.740', '121.290', '2025']) expect(fields[id] ?? '').not.toContain(kept)
})

test('church tax can be a column', () => {
  const fields = read(assessment, `
Bescheid für 2025 über Einkommensteuer und Kirchensteuer
Steuernummer 103/123/45678   Geburtsdatum 14.03.1988
                  Einkommensteuer  Kirchensteuer  Insgesamt
Festgesetzt             31.200,00       2.496,00  33.696,00
Abzug vom Lohn          30.100,00       2.408,00  32.508,00
                          Ehemann        Ehefrau
Bruttoarbeitslohn          84.000         51.000`)!
  expect(fields.churchTax).toBe('Kirchensteuer 2.496,00 2.408,00')
})

const CONTRACT = `
Arbeitsvertrag
zwischen der Muster AG, Industriestr. 1, 80331 München
und Herrn Max Mustermann, geboren am 14.03.1988, Musterweg 12, 86150 Augsburg

§ 1 Beginn und Tätigkeit
Das Arbeitsverhältnis beginnt am 01.02.2027.
§ 2 Probezeit
Die Frist richtet sich nach
§ 622 BGB und beträgt zwei Wochen.
§ 3 Vergütung
Das Gehalt beträgt 6.000,00 € brutto.
§ 4 Entgeltfortzahlung im Krankheitsfall
Bei Krankheit gilt das Gesetz.
§ 5
Nebentätigkeit
Der Schachverein ist genehmigt.
München, den 01.12.2026
Unterschrift`

test('an employment contract keeps start, probation and pay', () => {
  const fields = read(contract, CONTRACT)!
  expect(fields.start).toBe('Das Arbeitsverhältnis beginnt am 01.02.2027. Die Frist richtet sich nach § 622 BGB und beträgt zwei Wochen.')
  expect(fields.pay).toBe('Das Gehalt beträgt 6.000,00 € brutto.')
  expect(fields.other).toBe('Bei Krankheit gilt das Gesetz. Nebentätigkeit Der Schachverein ist genehmigt.')
  expect(fields.birth).toBe('14.03.1988')
  expect(fields.address).toContain('Musterweg 12')
})

test('recognises each document, and nothing in an ordinary letter', () => {
  const type = (drawing: string) => detect(draw(drawing))?.type.id
  expect(type(QUOTE)).toBe('invoice')
  expect(type(STATEMENT)).toBe('statement')
  expect(type(ASSESSMENT)).toBe('assessment')
  expect(type(CONTRACT)).toBe('contract')
  expect(type(`
Kündigung Arbeitsvertrag
1. Ich kündige zum 31.12.2026.
Bitte senden Sie die letzte Rechnung über 20,00 € an mich.`)).toBeUndefined()
})

test('each advice for hiding only names fields that exist', () => {
  const known = { quote: read(invoice, QUOTE)!, statement: read(statement, STATEMENT)! }
  for (const id of statement.useCases.flatMap((c) => c.redact)) expect(known.statement).toHaveProperty(id)
  for (const id of invoice.useCases.flatMap((c) => c.redact)) if (id !== 'pictures') expect(known.quote).toHaveProperty(id)
})

test('the parts of an ID card follow its frame, and a new frame replaces the old one', () => {
  const front = placeCard(0, 0, [100, 100, 300, 226], 'front')
  const number = front.find((t) => t.part!.field === 'number')!
  expect(number.box[0]).toBeGreaterThan(230)
  expect(number.box[3]).toBeLessThan(120)
  const again = placeCard(front.length, 0, [110, 105, 310, 231], 'front')
  const back = placeCard(front.length * 2, 0, [100, 300, 300, 426], 'back')
  const all = [...front, ...again, ...back]
  expect(all.filter((t) => !isReplaced(t, all))).toEqual([...again, ...back])
  const text = 'KOPIE\nfür Hotel Adler\n25.12.2026'
  expect(stampsFor(all, [again[0].id, again[1].id, back[0].id], ' für Hotel Adler ', new Date(2026, 11, 25))).toEqual([{ page: 0, box: again[0].part!.card, text }, { page: 0, box: back[0].part!.card, text }])
  expect(stampsFor(all, [])).toEqual([])
})
