import { Annotation, END, Send, START, StateGraph } from '@langchain/langgraph'
import { BlindPackage, parseVerdict, type Step, type Verdict } from './package.ts'
import type { TaskId } from './tasks.ts'
import type { Verifier } from './verifier.ts'

export const MAX_ROUNDS = 3

/** The worker does see the latest review: it has to fix what was found. */
export type Worker = (job: { taskId: TaskId; previousSteps: Step[]; review: Verdict | null }) => Step[] | Promise<Step[]>

const State = Annotation.Root({
  taskId: Annotation<TaskId>,
  round: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
  steps: Annotation<Step[]>({ reducer: (_, next) => next, default: () => [] }),
  reviews: Annotation<Verdict[]>({ reducer: (all, next) => [...all, ...next], default: () => [] }),
  outcome: Annotation<'accepted' | 'gave-up' | null>({ reducer: (_, next) => next, default: () => null }),
})
type State = typeof State.State

export function buildGraph({ worker, verifier }: { worker: Worker; verifier: Verifier }) {
  const work = async ({ taskId, round, steps, reviews }: State) => ({
    round: round + 1,
    steps: await worker({ taskId, previousSteps: steps, review: reviews.at(-1) ?? null }),
    // `verify` cannot see the round, so the limit is set here: in the last round only an acceptance replaces "gave-up".
    outcome: round + 1 >= MAX_ROUNDS ? ('gave-up' as const) : null,
  })

  // The input is parsed again on purpose: whatever the edge sends, an extra key stops the run before the verifier is called.
  const verify = async (input: unknown) => {
    const pkg = BlindPackage.parse(input)
    const verdict = parseVerdict(await verifier(pkg), pkg)
    return { reviews: [verdict], ...(verdict.wrongStep === null && { outcome: 'accepted' as const }) }
  }

  return new StateGraph(State)
    .addNode('work', work)
    .addNode('verify', verify)
    .addEdge(START, 'work')
    // A plain edge would hand over the full state, reviews included. `Send` hands over only what is named here.
    .addConditionalEdges('work', ({ taskId, steps }) => new Send('verify', { taskId, steps }), ['verify'])
    .addConditionalEdges('verify', ({ outcome }) => (outcome ? END : 'work'), ['work', END])
    .compile()
}
