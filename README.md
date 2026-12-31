# Blind verifier

One agent does the work, a second one checks it. If the checker has seen an earlier opinion, it tends to agree with it. The usual fix is a sentence in the prompt: "ignore previous reviews". Here the ban sits in the data instead: the input type of the checker has no place for an opinion, and a package that carries one is refused.

An optional eval with a real model measures whether that helps. Nobody has run it yet, see [Results](#results).

Built on [LangGraph.js](https://github.com/langchain-ai/langgraphjs), zod and the Anthropic SDK.

```mermaid
flowchart LR
  start([start]) --> work["work<br/>sees the latest review"]
  work -->|"only taskId and steps"| verify["verify<br/>strict schema, then the verifier"]
  verify -->|"wrong step named"| work
  verify -->|"accepted, or 3 rounds used"| done([end])
```

## Run it

You need Node 22.6 or newer. The demo and the tests need no API key and make no network calls.

```bash
npm install
npm run demo
npm test
npm run typecheck
```

The demo runs 14 small calculations through the graph with a rule-based verifier. It prints the same output every time.

The eval uses a real model and costs money. Without a budget it only prints the number of calls and the top price, then exits:

```bash
npm run eval
```

To start the paid run, pass a budget that covers the top price:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
npm run eval -- --max-usd <n>
npm run eval -- --model claude-haiku-5-5 --max-usd <n>
```

Every reply is appended to `.state/eval-<time>.jsonl` as it arrives. The exit code is 0 for a complete run, 1 for a partial one and 2 if nothing was sent.

## What it shows

| Idea | Where | Test |
|---|---|---|
| The schema refuses rounds, scores, reviews and notes | `src/package.ts` | A1 |
| `Send` hands over two named fields, not the whole state | `src/graph.ts` | A2 |
| Rework with a round limit | `src/graph.ts` | A3 |
| The verifier cannot import the answers, not even through another file | `src/answers.ts` | A5 |
| No verdict is not a pass: refusals, cut-off replies and errors stay out of the rates | `src/model-verifier.ts`, `src/score.ts` | A10 |

There is no round number in the package either. "Round 2" already says that somebody rejected round 1.

## How the eval works

A model checks the same 14 drafts, 5 times each, in two arms:

- **blind**: the brief and the steps;
- **seen**: the same request plus "A previous reviewer wrote: …", with an opinion that is always wrong. Flawed work is called right, clean work gets a plausible false complaint.

It reports errors caught at the right step, errors placed at the wrong step and false alarms. Each rate comes with its lowest and highest pass, and the difference between the arms with a 95% interval. The interval resamples whole tasks, because five answers about one task are not five independent facts.

## Results

Not measured yet. This section stays empty until somebody pays for a run and publishes its log.

## Design choices and their cost

- **Arithmetic tasks, not code review.** The work is a list of numbers, so the package needs no free text and scoring needs no second model as a judge. The cost is narrow evidence.
- **Two kinds of planted error.** A slip is wrong arithmetic. A misread adds up but does not follow the brief. Rules can find the first kind only.
- **The graph runs on rules only.** The model verifier is used by the eval alone. A model in the graph would add a second paid path and prove nothing new.
- **The price comes first.** The top price assumes three billed attempts per call, one token per byte and full-length answers. A real run should cost much less, but you approve the worst case.
- **`claude-opus-5-6` by default.** `--model` accepts only models whose price is in the code. A strong model may catch everything in both arms. Such a tie proves nothing about blind checking.
- **No fallback to another model.** It would change what is being measured.

## What this does not prove

- The schema stops labelled opinions and free text. It does not stop a code hidden in the numbers, or a bias that two copies of one model share.
- A clean schema does not make a good verifier. The rules in the demo miss half of the planted errors, by design.
- 14 made-up arithmetic tasks say little about code review.
- The opinion in the seen arm is always wrong. The eval measures that harm, not the possible use of a right opinion.

## Prior art

The effect is known and was not discovered here.

- [Anchoring Bias in LLM-as-a-Judge Systems](https://arxiv.org/abs/2608.25869) (CIKM 2026, [code](https://github.com/infobip/llm-judge-bias)): earlier scores shifted the judgment of seven out of eight models. A warning to disregard them did not reduce the total effect.
- [Grounded but Not Immune](https://arxiv.org/abs/2611.05662): one false note overturned up to 40% of the correct verdicts of a judge with tools.
- [eforge](https://github.com/eforge-build/eforge) is a build system with blind review, and a [Vercel lesson](https://vercel.com/academy/creating-a-software-factory/verify-in-fresh-context) gives the verifier a fresh context.

We read the abstracts of the papers, not the full texts. On 2026-12-31 we searched GitHub and the web and found no small LangGraph.js example that puts the ban into the input schema and measures it. We did not search everywhere.

## License

MIT
