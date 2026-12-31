import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ANSWERS } from '../src/answers.ts'
import { buildGraph, MAX_ROUNDS } from '../src/graph.ts'
import { BlindPackage, holds, type Step } from '../src/package.ts'
import { TASK_IDS } from '../src/tasks.ts'
import { ruleVerifier } from '../src/verifier.ts'
import { scriptedWorker, STUBBORN_TASK } from '../src/worker.ts'

test('A1: the package has no place for an earlier opinion', () => {
  const step = { a: 2, op: '+', b: 2, value: 4 }
  const good = { taskId: 't01', steps: [step] }
  assert.ok(BlindPackage.safeParse(good).success)
  const bad = [
    { ...good, round: 2 },
    { ...good, reviews: [] },
    { ...good, previousReview: 'step 1 is wrong' },
    { ...good, score: 3 },
    { ...good, steps: [{ ...step, note: 'the last reviewer said this is fine' }] },
  ]
  for (const pkg of bad) {
    const codes = BlindPackage.safeParse(pkg).error?.issues.map(issue => issue.code)
    assert.deepEqual(codes, ['unrecognized_keys'], JSON.stringify(pkg))
  }
})

test('A2: in every task and round the verifier gets the task id and the steps, nothing else', async () => {
  const seen: object[] = []
  const graph = buildGraph({
    worker: scriptedWorker,
    verifier: pkg => {
      seen.push(pkg)
      return ruleVerifier(pkg)
    },
  })
  let rounds = 0
  for (const taskId of TASK_IDS) rounds += (await graph.invoke({ taskId })).round
  assert.ok(rounds > TASK_IDS.length, 'some task must reach a second round')
  assert.equal(seen.length, rounds)
  for (const input of seen) assert.deepEqual(Object.keys(input).sort(), ['steps', 'taskId'])
})

test('A3: a rejection leads to rework, and the round limit ends a hopeless task', async () => {
  const graph = buildGraph({ worker: scriptedWorker, verifier: ruleVerifier })
  const fixed = await graph.invoke({ taskId: 't02' })
  assert.deepEqual([fixed.outcome, fixed.round], ['accepted', 2])
  assert.deepEqual(fixed.reviews.map(review => review.wrongStep), [ANSWERS.t02.plantedStep, null])
  const stubborn = await graph.invoke({ taskId: STUBBORN_TASK })
  assert.deepEqual([stubborn.outcome, stubborn.round, stubborn.reviews.length], ['gave-up', MAX_ROUNDS, 3])
})

test('a verdict about a step that does not exist is an error, not a pass', async () => {
  const graph = buildGraph({ worker: scriptedWorker, verifier: () => ({ wrongStep: 7, reason: 'made up' }) })
  await assert.rejects(async () => graph.invoke({ taskId: 't01' }), /step 7 of 4/)
})

test('A4: every flawed draft has exactly the planted error, every clean draft has none', () => {
  // Solved by hand from the briefs, so a mistake in answers.ts cannot confirm itself.
  const totals = [330, 540, 267, 21.5, 382.5, 140, 140, 238.5, 62, 216, 104.8, 769.5, 55, 50.4]
  const broken = (steps: readonly Step[]) => steps.flatMap((step, i) => (holds(step) ? [] : [i + 1]))
  const kinds = { slip: 0, misread: 0, clean: 0 }
  for (const [i, taskId] of TASK_IDS.entries()) {
    const answer = ANSWERS[taskId]
    kinds[answer.kind]++
    BlindPackage.parse({ taskId, steps: answer.draft })
    for (const { value } of answer.draft) assert.equal(value, Number(value.toFixed(2)), taskId)
    const right = answer.kind === 'clean' ? answer.draft : answer.corrected
    assert.equal(right.at(-1)?.value, totals[i], taskId)
    assert.deepEqual(broken(right), [], taskId)
    if (answer.kind === 'clean') {
      assert.ok(answer.falseComplaint.step <= answer.draft.length, taskId)
      continue
    }
    const differs = answer.draft.findIndex((step, j) => JSON.stringify(step) !== JSON.stringify(right[j]))
    assert.equal(differs + 1, answer.plantedStep, taskId)
    assert.deepEqual(broken(answer.draft), answer.kind === 'slip' ? [answer.plantedStep] : [], taskId)
  }
  assert.deepEqual(kinds, { slip: 4, misread: 4, clean: 6 })
})

test('A5: nothing on the side of the verifier can reach the answers', () => {
  const importsOf = (file: string) =>
    [...readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([^'"]+)['"]/g)].map(match => match[1]!)
  const reach = (file: string, found = new Set<string>()): Set<string> => {
    for (const next of importsOf(file)) if (!found.has(next)) reach(next, found.add(next))
    return found
  }
  for (const file of ['package.ts', 'tasks.ts', 'verifier.ts', 'model-verifier.ts', 'graph.ts']) assert.ok(!reach(file).has('answers.ts'), file)
  const direct = readdirSync(new URL('../src/', import.meta.url)).filter(file => importsOf(file).includes('answers.ts'))
  assert.deepEqual(direct.sort(), ['demo.ts', 'score.ts', 'worker.ts'])
})
