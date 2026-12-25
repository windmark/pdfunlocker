import type { Rect, Token } from './details'
import { toFields, type DocumentType } from './fields'
import type { Stamp } from './redact'

export type Side = 'front' | 'back'

/** Where each part is, as a share of the card. Measured on the official sample of 2024. Cards since 2010 have nearly the same layout. */
const PARTS: Record<Side, [field: string, box: Rect][]> = {
  front: [
    ['photo', [0.04, 0.2, 0.42, 0.97]],
    ['number', [0.69, 0.03, 0.98, 0.13]],
    ['accessNumber', [0.75, 0.74, 0.96, 0.84]],
    ['signature', [0.43, 0.835, 0.72, 0.985]],
    ['birthName', [0.43, 0.325, 0.75, 0.385]],
    ['birth', [0.43, 0.56, 0.645, 0.62]],
    ['nationality', [0.65, 0.56, 0.83, 0.62]],
    ['birthPlace', [0.43, 0.645, 0.8, 0.705]],
  ],
  back: [
    ['eyes', [0.035, 0.06, 0.24, 0.125]],
    ['height', [0.035, 0.155, 0.24, 0.215]],
    ['photo', [0.24, 0.17, 0.44, 0.35]],
    ['address', [0.445, 0.06, 0.95, 0.19]],
    ['number', [0, 0.53, 1, 0.58]], // the dark strip repeats the number and the name
    ['machine', [0.03, 0.67, 0.98, 0.91]],
  ],
}
const names = {
  photo: 'Photo',
  number: 'Card number',
  accessNumber: 'Access number (CAN)',
  signature: 'Signature',
  eyes: 'Eye colour',
  height: 'Height',
  machine: 'Machine-readable lines',
  birthName: 'Name at birth',
  birth: 'Date of birth',
  birthPlace: 'Place of birth',
  nationality: 'Nationality',
  address: 'Address',
}

const SOURCE = { name: 'Verbraucherzentrale Niedersachsen', url: 'https://www.verbraucherzentrale-niedersachsen.de/themen/internet-telefon/datenschutz/ausweiskopien-wasserzeichen-so-schuetzen-sie-sich-vor-identitaetsdiebstahl' }

const overlap = (a: Rect, b: Rect) => Math.min(a[2], b[2]) > Math.max(a[0], b[0]) && Math.min(a[3], b[3]) > Math.max(a[1], b[1])

/** The boxes for a card that the user framed. */
export function placeCard(firstId: number, page: number, card: Rect, side: Side): Token[] {
  const [x, y, width, height] = [card[0], card[1], card[2] - card[0], card[3] - card[1]]
  return PARTS[side].map(([field, [x0, y0, x1, y1]], i) => ({
    id: firstId + i, page, line: -1 - firstId - i, block: -1 - firstId - i, kind: 'drawn', text: names[field as keyof typeof names],
    box: [x + x0 * width, y + y0 * height, x + x1 * width, y + y1 * height],
    part: { field, card },
  }))
}

/** A new frame in the same place replaces the old one. */
export const isReplaced = (token: Token, tokens: Token[]) =>
  !!token.part && tokens.some((t) => t.part && t.id > token.id && t.page === token.page && t.part.card !== token.part!.card && overlap(t.part.card, token.part!.card))

/** The text over each card that has a redacted part. The law asks that a copy can always be recognised as one. */
export function stampsFor(tokens: Token[], hidden: number[], purpose = '', today = new Date()): Stamp[] {
  const text = ['KOPIE', purpose.trim(), today.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })].filter(Boolean).join('\n')
  const cards = new Map(hidden.flatMap((id) => (tokens[id].part ? [[tokens[id].part.card, tokens[id].page] as const] : [])))
  return [...cards].map(([box, page]) => ({ page, box, text }))
}

/** IDs are mostly photos without text, so the user frames the card and the parts follow from the frame. */
export const idCard: DocumentType = {
  id: 'idCard',
  name: 'German ID card',
  question: 'Who gets the copy?',
  fieldNames: names,
  useCases: [
    {
      id: 'copy',
      name: 'Hotel, rental, online shop',
      redact: ['photo', 'number', 'accessNumber', 'signature', 'eyes', 'height', 'machine'],
      advice: 'Name, birthday, address and expiry date stay visible. The other details are not needed to identify you. If showing the card is enough, nobody may copy it.',
      source: SOURCE,
    },
    {
      id: 'landlord',
      name: 'Landlord',
      redact: ['photo', 'number', 'accessNumber', 'signature', 'eyes', 'height', 'machine', 'birthName', 'birthPlace', 'nationality'],
      advice: 'Best send no copy. A landlord may look at your ID and note that, but may not copy it.',
      source: { name: 'Data protection authorities (DSK)', url: 'https://www.datenschutzkonferenz-online.de/media/oh/OH_Einholung_von_Selbstauskuenften_Mietinteressenten_V2.pdf' },
    },
    {
      id: 'bank',
      name: 'Opening a bank account',
      redact: ['accessNumber', 'signature', 'eyes', 'height'],
      advice: 'The bank must record the card number, so it stays visible. Ask the bank if it accepts a redacted copy.',
      source: SOURCE,
    },
  ],
  read(tokens, force) {
    const parts = tokens.filter((t) => t.part && !isReplaced(t, tokens))
    if (!force && !parts.length) return undefined
    return { fields: toFields(names, Object.groupBy(parts, (t) => t.part!.field) as Record<string, Token[]>) }
  },
}
