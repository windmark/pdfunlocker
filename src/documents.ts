import { assessment } from './assessment'
import { contract } from './contract'
import type { Token } from './details'
import type { DocumentType, Reading } from './fields'
import { idCard } from './idcard'
import { invoice } from './invoice'
import { payslip } from './payslip'
import { statement } from './statement'

/** The first one that recognises a file wins. The invoice is last, because its words also stand in the others. */
export const DOCUMENTS: DocumentType[] = [idCard, assessment, payslip, statement, contract, invoice]

export function detect(tokens: Token[]): { type: DocumentType; reading: Reading } | undefined {
  for (const type of DOCUMENTS) {
    const reading = type.read(tokens)
    if (reading) return { type, reading }
  }
}
