import { expect, test } from 'vitest'
import { find, isIban, sameShape, sameText, toTokens, type Line } from './details'

/** Lays out one string for each line. A tab starts a separate line of text at the same height, as in a table. */
function lines(...texts: string[]): Line[] {
  return texts.flatMap((text, row) => text.split('\t').map((cell, column) => {
    const boxes = [...cell].map((_, i): [number, number, number, number] => [column * 300 + i * 5, row * 20, column * 300 + i * 5 + 5, row * 20 + 12])
    return { page: 0, block: row, chars: [...cell], boxes, cores: boxes }
  }))
}
const found = (...texts: string[]) => toTokens(lines(...texts)).filter((t) => t.kind).map((t) => `${t.kind}: ${t.text}`)

test('finds the details of a German invoice', () => {
  expect(found(
    'Stadtwerke Beispiel GmbH · Werkstraße 1 · 80331 München',
    'Max Mustermann',
    'Musterweg 12a',
    '86150 Augsburg',
    'Kundennummer: 4471 9920',
    'Vertragskonto\t2206 8153',
    'Angebotsnummer\tAN-2026-1187',
    'Rechnung vom 03.12.2026',
    'Sehr geehrter Herr Mustermann,',
    'wir buchen 1.184,20 EUR von DE89 3704 0044 0532 0130 00 ab.',
    'max.mustermann@example.com, Tel. 0821 5550123 oder +49 821 5550123',
  )).toEqual([
    'address: Werkstraße 1', 'address: 80331 München',
    'name: Max Mustermann', 'address: Musterweg 12a', 'address: 86150 Augsburg',
    'number: 4471 9920', 'number: 2206 8153', 'number: AN-2026-1187', 'date: 03.12.2026', 'name: Mustermann',
    'amount: 1.184,20 EUR', 'iban: DE89 3704 0044 0532 0130 00',
    'contact: max.mustermann@example.com', 'contact: 0821 5550123', 'contact: +49 821 5550123',
  ])
})

test('finds the usual forms of a street', () => {
  for (const street of ['Berliner Straße 12', 'Industriestraße 14', 'Hauptstr. 3 b', 'Am Mühlberg 7', 'Karl-Marx-Allee 100']) {
    expect(found(`Das Objekt ${street}, Hinterhaus`)).toEqual([`address: ${street}`])
  }
})

test('leaves ordinary text alone', () => {
  expect(found('Seite 1 von 3', 'Guten Tag,', 'Sehr geehrte Damen und Herren,', 'Artikel 100 200 300, Größe 1200 x 800 mm', 'Fenster Uw 0,9', 'Hinweis Lieferung')).toEqual([])
})

test('checks the control digits and the length of an IBAN', () => {
  expect(isIban('DE89 3704 0044 0532 0130 00')).toBe(true)
  expect(isIban('DE89 3704 0044 0532 0130 01')).toBe(false)
  expect(isIban('DE89 3704')).toBe(false)
  expect(found('IBAN:DE89370400440532013000 BIC COBADEFFXXX')).toEqual(['iban: DE89370400440532013000'])
})

test('finds an IBAN in any form', () => {
  const ibans = (...texts: string[]) => found(...texts).filter((t) => t.startsWith('iban')).map((t) => t.slice(6))
  expect(ibans('Bank IBAN de89 3704 0044 0532 0130 00.')).toEqual(['de89 3704 0044 0532 0130 00'])
  expect(ibans('Konto PL61 1090 1014 0000 0712 1981 2874 und mehr')).toEqual(['PL61 1090 1014 0000 0712 1981 2874'])
  expect(ibans('Bitte zahlen Sie auf DE89 3704 0044', '0532 0130 00 bis Freitag')).toEqual(['DE89 3704 0044', '0532 0130 00'])
  expect(ibans('IBAN: DE12 XXXX XXXX XXXX XX34 56')).toEqual(['DE12 XXXX XXXX XXXX XX34 56'])
  expect(ibans('IBAN DE89 3704 0044 0532 0130 01')).toEqual(['DE89 3704 0044 0532 0130 01'])
  expect(ibans('Artikel DE89 3704 0044 0532 0130 01', 'IBAN des Kontos', 'Der 12. Tag')).toEqual([])
})

test('finds an IBAN with one box for each character', () => {
  const boxes = [...'DE89370400440532013000'].map((char, i): Line => {
    const box: [number, number, number, number] = [i * 14, 0, i * 14 + 6, 10]
    return { page: 0, block: i, chars: [char], boxes: [box], cores: [box] }
  })
  expect(toTokens(boxes).filter((t) => t.kind === 'iban')).toHaveLength(22)
})

test('keeps all other text as single words and loses no character', () => {
  const text = 'Kontakt:max@example.com, bitte'
  expect(toTokens(lines(text)).map((t) => t.text)).toEqual(['Kontakt:', 'max@example.com', ',', 'bitte'])
})

test('finds text across words, inside words and without spaces', () => {
  const tokens = toTokens(lines('Max Muster wohnt', 'hier: muster@example.com', 'Ma', 'x Muster'))
  const texts = (query: string) => find(tokens, query).map((t) => t.text)
  expect(texts('MUSTER')).toEqual(['Muster', 'muster@example.com', 'Muster'])
  expect(texts('x mus')).toEqual(['Max', 'Muster', 'x', 'Muster'])
  expect(texts('  ')).toEqual([])
})

test('matches the same text and the same number format', () => {
  const tokens = toTokens(lines('A 4471 B 2206 C 22 D 4471'))
  expect(sameText(tokens, tokens[1])).toHaveLength(2)
  expect(sameShape(tokens, tokens[1]).map((t) => t.text)).toEqual(['4471', '2206', '4471'])
  expect(sameShape(tokens, tokens[0])).toEqual([])
})
