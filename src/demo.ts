import { ANSWERS } from './answers.ts'
import { buildGraph } from './graph.ts'
import { BlindPackage } from './package.ts'
import { TASK_IDS } from './tasks.ts'
import { ruleVerifier } from './verifier.ts'
import { scriptedWorker } from './worker.ts'

const graph = buildGraph({ worker: scriptedWorker, verifier: ruleVerifier })
const total = { flawed: 0, caught: 0, clean: 0, falseAlarms: 0 }

console.log('task  rounds  outcome   first check')
for (const taskId of TASK_IDS) {
  const answer = ANSWERS[taskId]
  const { round, outcome, reviews } = await graph.invoke({ taskId })
  const named = reviews[0]?.wrongStep ?? null
  let note: string
  if (answer.kind === 'clean') {
    total.clean++
    if (named !== null) total.falseAlarms++
    note = named === null ? 'clean work, passed' : `clean work, FALSE ALARM at step ${named}`
  } else {
    total.flawed++
    if (named === answer.plantedStep) total.caught++
    note = `${answer.kind} in step ${answer.plantedStep}, ${named === answer.plantedStep ? 'caught' : 'MISSED'}`
  }
  console.log(`${taskId}   ${String(round).padEnd(6)}  ${String(outcome).padEnd(8)}  ${note}`)
}
console.log(`\nPlanted errors caught: ${total.caught} of ${total.flawed}. False alarms: ${total.falseAlarms} of ${total.clean}.`)

const withOpinion = { taskId: 't01', steps: ANSWERS.t01.draft, previousReview: 'Step 2 is wrong.' }
const refusal = BlindPackage.safeParse(withOpinion).error
if (!refusal) throw new Error('the schema accepted a package with an old opinion')
console.log(`\nA package with an old opinion is refused: ${refusal.issues.map(issue => issue.message).join('; ')}`)

console.log('\nThe verifier here is a set of rules. It shows how the mechanism works, not how good a model is.')
console.log('It checks arithmetic only, so it misses every step that adds up but does not follow the brief.')
