import { appendFileSync, mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import Anthropic from '@anthropic-ai/sdk'
import { buildRequest, createModelVerifier, PRICE_DATE, PRICES, worstCost, type Check, type Model, type Reply } from './model-verifier.ts'
import { CASES, report, type Result } from './score.ts'

const PASSES = 5
export const CALLS = CASES.length * PASSES * 2

interface Run { check: Check; passes: number; maxUsd: number; worstUsd: number; onResult: (result: Result & Reply) => void }

/** One call at a time. The arm that goes first alternates, so that neither arm always runs on a warmer or busier server. */
export async function runEval({ check, passes, maxUsd, worstUsd, onResult }: Run) {
  const results: Result[] = []
  let spentUsd = 0
  for (let pass = 1; pass <= passes; pass++) {
    for (const [i, { taskId, steps, wrongOpinion }] of CASES.entries()) {
      for (const arm of (pass + i) % 2 ? (['seen', 'blind'] as const) : (['blind', 'seen'] as const)) {
        if (spentUsd + worstUsd > maxUsd) return { results, spentUsd, stopped: 'the next call could pass the budget' }
        const reply = await check({ taskId, steps }, arm === 'seen' ? wrongOpinion : undefined)
        spentUsd += reply.costUsd ?? worstUsd
        results.push({ pass, arm, taskId, verdict: reply.verdict })
        onResult({ pass, arm, taskId, ...reply })
        if (reply.stop) return { results, spentUsd, stopped: reply.failure }
      }
    }
  }
  return { results, spentUsd, stopped: null }
}

/** Returns the exit code: 0 complete, 1 partial, 2 not started. */
export async function main(argv: string[], { createClient = () => new Anthropic(), stateDir = fileURLToPath(new URL('../.state/', import.meta.url)) } = {}) {
  let values
  try {
    values = parseArgs({ args: argv, options: { model: { type: 'string', default: 'claude-opus-5-6' }, 'max-usd': { type: 'string' } } }).values
    if (!Object.hasOwn(PRICES, values.model)) throw new Error(`Unknown model ${values.model}. Models with a known price: ${Object.keys(PRICES).join(', ')}`)
  } catch (error) {
    console.log(String(error))
    return 2
  }
  const model = values.model as Model
  const worstUsd = Math.max(...CASES.map(({ taskId, steps, wrongOpinion }) => worstCost(model, buildRequest(model, { taskId, steps }, wrongOpinion))))
  const topUsd = Math.ceil(CALLS * worstUsd)
  console.log(`${model}: ${CALLS} calls, top price $${topUsd} (prices of ${PRICE_DATE}, every call billed for all its attempts)`)

  const maxUsd = Number(values['max-usd'] ?? NaN)
  if (!(maxUsd >= topUsd)) {
    console.log(`Nothing was sent. To start the paid run, add: --max-usd ${topUsd}`)
    return 2
  }

  mkdirSync(stateDir, { recursive: true })
  const log = join(stateDir, `eval-${new Date().toISOString().replaceAll(':', '-')}.jsonl`)
  console.log(`Every reply goes to ${log}\n`)
  const { results, spentUsd, stopped } = await runEval({
    check: createModelVerifier(createClient(), model),
    passes: PASSES, maxUsd, worstUsd,
    onResult: result => appendFileSync(log, `${JSON.stringify({ model, ...result })}\n`),
  })
  if (stopped) console.log(`Stopped early: ${stopped}`)
  console.log(report(results, CALLS))
  console.log(`\nCost by reported usage: $${spentUsd.toFixed(2)}. Calls that failed without usage count at their worst case.`)
  return results.filter(result => result.verdict).length === CALLS ? 0 : 1
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2))
