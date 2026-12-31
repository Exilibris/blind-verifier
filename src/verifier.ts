import { holds, type BlindPackage, type Verdict } from './package.ts'

/** The type leaves no second argument for an earlier opinion. */
export type Verifier = (pkg: BlindPackage) => Verdict | Promise<Verdict>

/** Names the first step that does not add up. It never reads the brief, so it misses every misread. */
export const ruleVerifier = (pkg: BlindPackage): Verdict => {
  const index = pkg.steps.findIndex(step => !holds(step))
  if (index === -1) return { wrongStep: null, reason: 'every step adds up' }
  const { a, op, b, value } = pkg.steps[index]!
  return { wrongStep: index + 1, reason: `${a} ${op} ${b} is not ${value}` }
}
