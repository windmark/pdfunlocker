/** Helpers for the tests of the document types. */
import { toTokens, type Line, type Rect } from './details'
import type { DocumentType } from './fields'

/** Reads a drawing: the column of a character is its place on the page. Two spaces start a new piece of text. */
export function draw(drawing: string) {
  const lines: Line[] = drawing.split('\n').flatMap((row, y) => [...row.matchAll(/\S+(?: \S+)*/g)].map((cell) => {
    const chars = [...cell[0]]
    const boxes = chars.map((_, i): Rect => [(cell.index + i) * 6, y * 14, (cell.index + i + 1) * 6, y * 14 + 11])
    return { page: 0, block: y, chars, boxes, cores: boxes }
  }))
  return toTokens(lines)
}

/** The text of each field that the document type finds. */
export function read(type: DocumentType, drawing: string, force?: boolean): Record<string, string> | undefined {
  const tokens = draw(drawing)
  const reading = type.read(tokens, force)
  return reading && Object.fromEntries(Object.entries(reading.fields).map(([id, { ids }]) => [id, ids.toSorted((a, b) => a - b).map((i) => tokens[i].text).join(' ')]))
}
