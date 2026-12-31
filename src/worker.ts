import { ANSWERS } from './answers.ts'
import type { Worker } from './graph.ts'
import type { TaskId } from './tasks.ts'

/** On this task the worker never fixes anything, which shows the round limit. */
export const STUBBORN_TASK: TaskId = 't13'

/** Submits the draft, then the corrected steps once the planted step is named. */
export const scriptedWorker: Worker = ({ taskId, previousSteps, review }) => {
  const answer = ANSWERS[taskId]
  if (!review) return answer.draft
  const found = answer.kind !== 'clean' && review.wrongStep === answer.plantedStep
  return found && taskId !== STUBBORN_TASK ? answer.corrected : previousSteps
}
