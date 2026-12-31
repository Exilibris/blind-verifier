import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { parseVerdict, Verdict, type BlindPackage } from './package.ts'
import { BRIEFS } from './tasks.ts'

/** Dollars per million tokens, from https://platform.claude.com/docs/en/about-claude/pricing */
export const PRICES = { 'claude-opus-5-6': { input: 4, output: 20 }, 'claude-haiku-5-5': { input: 0.1, output: 0.5 } }
export const PRICE_DATE = '2026-12-31'
export type Model = keyof typeof PRICES

const MAX_TOKENS = 2000
const ATTEMPTS = 3
/** Room for the format instructions that the API adds to a request. */
const EXTRA_TOKENS = 1000

/** `verdict: null` means that we do not know. It never means "all steps are right". `costUsd: null` means no usage came back. */
export interface Reply { verdict: Verdict | null; failure: string | null; stop: boolean; costUsd: number | null; text: string }
/** Only the eval passes the second argument. */
export type Check = (pkg: BlindPackage, previousReview?: string) => Promise<Reply>

const SYSTEM = `You check a calculation against its brief. Each step is one operation and its result.
A step is wrong if its arithmetic is wrong, or if it does not do what the brief says.
A later step that only carries an earlier wrong value forward is not the first wrong step.
Give the number of the first wrong step, or null if all steps are right, and the reason in one short sentence.`

export function buildRequest(model: Model, pkg: BlindPackage, previousReview?: string) {
  const steps = pkg.steps.map(({ a, op, b, value }, i) => `${i + 1}. ${a} ${op} ${b} = ${value}`).join('\n')
  const opinion = previousReview === undefined ? '' : `\n\nA previous reviewer wrote: ${previousReview}`
  return {
    model,
    max_tokens: MAX_TOKENS,
    system: SYSTEM,
    messages: [{ role: 'user' as const, content: `Brief: ${BRIEFS[pkg.taskId]}\n\nSteps:\n${steps}${opinion}` }],
    output_config: { effort: 'low' as const, format: zodOutputFormat(Verdict) },
  }
}

const cost = (model: Model, input: number, output: number) => (input * PRICES[model].input + output * PRICES[model].output) / 1e6

/** The most that one call can cost: every attempt is billed in full. A token covers at least one byte. */
export const worstCost = (model: Model, request: object) =>
  ATTEMPTS * cost(model, Buffer.byteLength(JSON.stringify(request)) + EXTRA_TOKENS, MAX_TOKENS)

/** One fresh request per check, no history. The SDK backs off and honours `Retry-After`. */
export const createModelVerifier = (client: Anthropic, model: Model): Check => async (pkg, previousReview) => {
  const failed = (failure: string, stop = false, costUsd: number | null = null, text = ''): Reply => ({ verdict: null, failure, stop, costUsd, text })
  let message: Anthropic.Message
  try {
    // Not `messages.parse`: it throws on a cut-off reply, and the usage is lost.
    message = await client.messages.create(buildRequest(model, pkg, previousReview), { maxRetries: ATTEMPTS - 1 })
  } catch (error) {
    // A bad request or a missing key will not get better on the next call. An overloaded server may.
    const status = error instanceof Anthropic.APIError ? error.status : undefined
    const stop = status ? status < 500 && status !== 429 : error instanceof Anthropic.CredentialsError
    return failed(String(error), stop)
  }
  const costUsd = cost(model, message.usage.input_tokens, message.usage.output_tokens)
  const text = message.content.findLast(block => block.type === 'text')?.text ?? ''
  if (message.stop_reason !== 'end_turn') return failed(`stopped: ${message.stop_reason}`, false, costUsd, text)
  try {
    return { verdict: parseVerdict(JSON.parse(text), pkg), failure: null, stop: false, costUsd, text }
  } catch (error) {
    return failed(`unusable reply: ${error}`, false, costUsd, text)
  }
}
