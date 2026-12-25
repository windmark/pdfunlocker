import { expect, test } from 'vitest'
import { toTokens, type Line, type Rect } from './details'
import { FIELDS, readPayslip, USE_CASES, type Field } from './payslip'

/** Reads a drawing: the column of a character is its place on the page. Two spaces start a new piece of text. */
function page(drawing: string) {
  const lines: Line[] = drawing.split('\n').flatMap((row, y) => [...row.matchAll(/\S+(?: \S+)*/g)].map((cell) => {
    const chars = [...cell[0]]
    const boxes = chars.map((_, i): Rect => [(cell.index + i) * 6, y * 14, (cell.index + i + 1) * 6, y * 14 + 11])
    return { page: 0, block: y, chars, boxes, cores: boxes }
  }))
  return toTokens(lines)
}
function read(drawing: string) {
  const tokens = page(drawing)
  const payslip = readPayslip(tokens)
  return payslip && Object.fromEntries((Object.keys(FIELDS) as Field[]).filter((f) => payslip.fields[f]).map((f) => [f, payslip.fields[f]!.toSorted((a, b) => a - b).map((id) => tokens[id].text).join(' ')]))
}

// Labels above the values, as in a DATEV form.
const GRID = `
Abrechnung der Brutto/Netto-Bezüge für November 2026                          Muster AG

Personal-Nr.  Geburtsdatum  StKl  Faktor  Ki.Frbtr.  Konfession  Freibetrag jährl.
00417         14.03.1988    4     0,953   1,0        rk          1.200,00
SV-Nummer       Krankenkasse              KK %   PGRS   BGRS
53 140388 M 042 Techniker Krankenkasse    17,05  101    1111
Eintritt      Resturlaub   Krankh. Tg.   Steuer-ID
01.02.2019    12,50        3             12 345 678 901

*00417*
Max Mustermann
Musterweg 12
86150 Augsburg

Gehalt                                                        5.200,00
Gesamt-Brutto                                                 5.200,00

Steuer-Brutto   Lohnsteuer   Kirchensteuer   Solidaritätszuschlag
5.200,00        842,16       67,37           0,00
SV-Brutto       KV-Beitrag   RV-Beitrag      AV-Beitrag   PV-Beitrag
5.200,00        443,30       483,60          67,60        93,60

Netto-Verdienst                                               3.202,37
Pfändung                                                      150,00-
VWL Überweisung                                               40,00-
Auszahlungsbetrag                                             3.012,37
Bank Musterbank   IBAN DE89 3704 0044 0532 0130 00`

test('reads a form with the labels above the values', () => {
  expect(read(GRID)).toEqual({
    staffNumber: '00417 *00417*',
    officialNumbers: '53 140388 M 042 12 345 678 901',
    birth: '14.03.1988',
    religion: 'rk',
    churchTax: '67,37',
    taxClass: '4 0,953',
    children: '1,0',
    allowance: '1.200,00',
    insurer: 'Techniker 17,05',
    insuranceKeys: '101 1111',
    entry: '01.02.2019',
    absence: '12,50 3',
    taxes: '842,16 0,00',
    social: '443,30 483,60 67,60 93,60',
    deductions: 'Pfändung 150,00 - VWL Überweisung 40,00 -',
    bank: 'DE89 3704 0044 0532 0130 00',
    net: '3.202,37 3.012,37',
  })
})

test('reads a list with the values to the right', () => {
  expect(read(`
Entgeltabrechnung Dezember 2026
Personalnummer: 88123            Steuerklasse: 3
Geburtsdatum: 02.07.1990         Kinderfreibeträge: 0,5
Konfession: ev                   Krankenkasse: AOK Bayern
Grundgehalt                                    4.000,00 €
Lohnsteuer               4.000,00              310,50 €
Kirchensteuer            4.000,00              24,84 €
Krankenversicherung      4.000,00    8,75 %    350,00 €
Nettolohn                                      2.700,00 €
Auszahlung                                     2.700,00 €`)).toEqual({
    staffNumber: '88123',
    birth: '02.07.1990',
    religion: 'ev',
    churchTax: '4.000,00 24,84 €',
    taxClass: '3',
    children: '0,5',
    insurer: 'AOK Bayern',
    taxes: '4.000,00 310,50 €',
    social: '4.000,00 8,75 % 350,00 €',
    net: '2.700,00 € 2.700,00 €',
  })
})

test('does not take other documents for a payslip', () => {
  expect(read('Kreditangebot über 45.000 €\nIhr Netto 3.200,00 €\nBitte senden Sie zwei Gehaltsabrechnungen.\nIBAN DE89 3704 0044 0532 0130 00\nGeburtsdatum 01.02.1990')).toBeUndefined()
  expect(read('Rechnung\nKundennummer 12345\nNetto 100,00 €\nBrutto 119,00 €')).toBeUndefined()
})

test('no use case hides what the recipient needs', () => {
  const redact = (id: string) => USE_CASES.find((c) => c.id === id)!.redact
  expect(redact('landlord')).not.toContain('net')
  expect(redact('loan')).toEqual([])
  expect(redact('elterngeld')).toEqual([])
  for (const field of ['taxes', 'social'] as const) expect(redact('wohngeld')).not.toContain(field)
  // The amount of church tax would tell the religion.
  for (const { id, redact: fields } of USE_CASES) if (id !== 'wohngeld') expect(fields.includes('religion')).toBe(fields.includes('churchTax'))
})
