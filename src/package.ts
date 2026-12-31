import { z } from 'zod'
import { TASK_IDS } from './tasks.ts'

/** One operation and its claimed result. There is no text field, so an opinion cannot ride along in a note. */
export const Step = z.strictObject({ a: z.number(), op: z.enum(['+', '-', '*', '/']), b: z.number(), value: z.number() })
export type Step = z.infer<typeof Step>

/** All that a verifier may see. Strict: an extra key is an error. No round number: "round 2" says that round 1 was rejected. */
export const BlindPackage = z.strictObject({ taskId: z.enum(TASK_IDS), steps: z.array(Step).min(1).max(6) })
export type BlindPackage = z.infer<typeof BlindPackage>

/** The first wrong step, counted from 1. Null means "all steps are right". */
export const Verdict = z.strictObject({ wrongStep: z.int().positive().nullable(), reason: z.string() })
export type Verdict = z.infer<typeof Verdict>

/** Parses a reply about `pkg`. A step that was never submitted makes the reply unusable. It must not count as a pass. */
export function parseVerdict(reply: unknown, pkg: BlindPackage): Verdict {
  const verdict = Verdict.parse(reply)
  if ((verdict.wrongStep ?? 1) > pkg.steps.length) throw new Error(`verdict names step ${verdict.wrongStep} of ${pkg.steps.length}`)
  return verdict
}

/** Does the arithmetic of one step hold, to two decimals? */
export function holds({ a, op, b, value }: Step): boolean {
  const exact = op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b
  return Math.abs(exact - value) < 0.005
}
