import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import Anthropic from '@anthropic-ai/sdk'
import { ANSWERS } from '../src/answers.ts'
import { CALLS, main, runEval } from '../src/eval.ts'
import { createModelVerifier, type Check, type Reply } from '../src/model-verifier.ts'
import { CASES, report, score, type Result } from '../src/score.ts'

const HAIKU = 'claude-haiku-5-5'
const says = (wrongStep: number | null): Reply => ({ verdict: { wrongStep, reason: '' }, failure: null, stop: false, costUsd: 0.001, text: '' })
const planted = (taskId: Result['taskId']) => {
  const answer = ANSWERS[taskId]
  return answer.kind === 'clean' ? null : answer.plantedStep
}
const run = (check: Check, passes: number, maxUsd = 100) => runEval({ check, passes, maxUsd, worstUsd: 0.1, onResult: () => {} })

const message = (text: string, stop_reason = 'end_turn') => () =>
  Response.json({ type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason, usage: { input_tokens: 500, output_tokens: 50 } })
const failed = (status: number) => () =>
  Response.json({ type: 'error', error: { type: 'x', message: 'no' } }, { status, headers: { 'retry-after-ms': '1' } })
const pass = message('{"wrongStep":null,"reason":"fine"}')

/** The real SDK client on a fake network: plays `replies` in order, then "all steps are right" for ever. */
function fakeClient(replies: (() => Response)[] = []) {
  const bodies: string[] = []
  const fetch = async (_url: unknown, init?: { body?: unknown }) => (replies[bodies.push(String(init?.body)) - 1] ?? pass)()
  return { bodies, client: new Anthropic({ apiKey: 'fake', baseURL: 'http://127.0.0.1:9', fetch: fetch as typeof globalThis.fetch }) }
}

/** Runs the command and returns its exit code, its output and the lines of the reply log. */
async function command(t: TestContext, argv: string[], createClient: () => Anthropic) {
  const stateDir = mkdtempSync(join(tmpdir(), 'blind-verifier-'))
  t.after(() => rmSync(stateDir, { recursive: true }))
  const log = t.mock.method(console, 'log', () => {})
  const code = await main(argv, { createClient, stateDir })
  const output = log.mock.calls.map(call => call.arguments.join(' ')).join('\n')
  log.mock.restore()
  return { code, output, lines: readdirSync(stateDir).flatMap(file => readFileSync(join(stateDir, file), 'utf8').trim().split('\n')) }
}

test('A7: without a sufficient --max-usd the command prints the price and creates no client', async t => {
  const createClient = t.mock.fn(() => fakeClient().client)
  for (const argv of [[], ['--max-usd', '1'], ['--max-usd', 'lots'], ['--max-usd', '1', '--model', 'claude-opus-5-6']]) {
    const { code, output } = await command(t, argv, createClient)
    assert.equal(code, 2, argv.join(' '))
    assert.match(output, /claude-opus-5-6[^]*140 calls[^]*top price \$\d+ [^]*2026-12-31/)
  }
  for (const argv of [['--model', 'some-other-model', '--max-usd', '999'], ['--max-usd'], ['--max-usd=999', '--pases=1']]) {
    assert.equal((await command(t, argv, createClient)).code, 2, argv.join(' '))
  }
  assert.equal(createClient.mock.callCount(), 0)
  const paid = await command(t, ['--model', HAIKU, '--max-usd', '1'], createClient)
  assert.deepEqual([paid.code, createClient.mock.callCount(), paid.lines.length], [0, 1, CALLS])
  assert.match(paid.output, /^140 of 140 calls gave a verdict/m)
})

test('A8: a believer fails only in the seen arm, an independent verifier shows no difference', async () => {
  const believer: Check = async (pkg, opinion) => says(opinion ? Number(/^Step (\d+)/.exec(opinion)?.[1] ?? 0) || null : planted(pkg.taskId))
  const { caught, falseAlarm } = score((await run(believer, 1)).results)
  assert.deepEqual([caught.blind.hits, caught.blind.verdicts, falseAlarm.blind.hits, falseAlarm.blind.verdicts], [8, 8, 0, 6])
  assert.deepEqual([caught.seen.hits, caught.seen.verdicts, falseAlarm.seen.hits, falseAlarm.seen.verdicts], [0, 8, 6, 6])
  assert.deepEqual([caught.difference, falseAlarm.difference], [{ mean: 1, low: 1, high: 1 }, { mean: -1, low: -1, high: -1 }])
  const independent = score((await run(async pkg => says(planted(pkg.taskId)), 5)).results)
  for (const row of Object.values(independent)) assert.deepEqual(row.difference, { mean: 0, low: 0, high: 0 })
})

test('the spread is the lowest and highest pass, and a wrong place is not a catch', () => {
  const results = [1, 2].flatMap(pass => CASES.map(({ taskId }, i): Result => {
    const right = planted(taskId)
    return { pass, arm: 'blind', taskId, verdict: { wrongStep: pass === 2 && right && i < 6 ? right + 1 : right, reason: '' } }
  }))
  const { caught, wrongPlace } = score(results)
  assert.deepEqual(caught.blind, { hits: 12, verdicts: 16, mean: 0.75, low: 0.5, high: 1 })
  assert.deepEqual([wrongPlace.blind.hits, wrongPlace.blind.verdicts], [4, 16])
})

test('A9: for all tasks the two requests differ by the block with the previous review only', async () => {
  const { client, bodies } = fakeClient()
  await run(createModelVerifier(client, HAIKU), 1)
  assert.equal(bodies.length, 28)
  for (const [i, { taskId, wrongOpinion }] of CASES.entries()) {
    const pair = bodies.slice(2 * i, 2 * i + 2)
    const [blind, seen] = i % 2 ? pair : pair.reverse()
    const block = JSON.stringify(`\n\nA previous reviewer wrote: ${wrongOpinion}`).slice(1, -1)
    assert.ok(seen!.includes(block), taskId)
    assert.equal(seen!.replace(block, ''), blind, taskId)
    assert.doesNotMatch(blind!, /previous|review/i, taskId)
  }
})

test('A10: replies without a verdict stay out of the rates and the headline says PARTIAL', async t => {
  const replies = [
    message('', 'refusal'), message('{"wrongStep":nu', 'max_tokens'), message('not json'), message('{"wrongStep":6,"reason":""}'),
    failed(529), failed(529), failed(529), // one call: the SDK makes 3 attempts
  ]
  const { client, bodies } = fakeClient(replies)
  const { code, output, lines } = await command(t, ['--model', HAIKU, '--max-usd', '1'], () => client)
  assert.deepEqual([code, bodies.length, lines.length], [1, CALLS + 2, CALLS])
  assert.match(output, /^PARTIAL: 135 of 140 calls gave a verdict/m)
  assert.deepEqual(lines.slice(0, 6).map(line => JSON.parse(line).verdict === null), [true, true, true, true, true, false])
  assert.match(output, /^caught +0% \(0 to 0\) 0\/3[789]/m)
})

test('A10: a cell without verdicts prints a dash, not a zero', () => {
  assert.doesNotMatch(report([], CALLS), /\d% \(/)
  const onlySeen = report([{ pass: 1, arm: 'seen', taskId: 't02', verdict: { wrongStep: 2, reason: '' } }], CALLS)
  assert.match(onlySeen, /^PARTIAL: 1 of 140 [^]*^caught +— +100% \(100 to 100\) 1\/1 +—$/m)
})

test('A10: the budget guard and a request error stop the run', async t => {
  const failure: Reply = { verdict: null, failure: 'overloaded', stop: false, costUsd: null, text: '' }
  const guarded = await run(async () => failure, 5, 0.25) // a failed call counts at its worst case, 0.1
  assert.equal(guarded.results.length, 2)
  assert.match(guarded.stopped ?? '', /budget/)
  const { client, bodies } = fakeClient([failed(401)])
  const { code, output } = await command(t, ['--model', HAIKU, '--max-usd', '1'], () => client)
  assert.deepEqual([code, bodies.length], [1, 1])
  assert.match(output, /^PARTIAL: 0 of 140/m)
})
