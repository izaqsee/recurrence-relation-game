import { buildFormulaCatalog, generateCandidate } from '../src/generator.js'
import { simulateFormula } from '../src/simulation.js'

const seeds = [
  ...Array.from({ length: 20 }, (_, index) => `rrg-${String(index + 1).padStart(3, '0')}`),
  'alpha-4',
  'multi-goal-21',
]
const forbiddenSyntax = /\b(?:if|switch|true|false)\b|[?:<>=!&|]/
const catalog = buildFormulaCatalog()

for (const formula of catalog) {
  assert(!forbiddenSyntax.test(formula.xNext), `forbidden x formula: ${formula.xNext}`)
  assert(!forbiddenSyntax.test(formula.yNext), `forbidden y formula: ${formula.yNext}`)
}

for (const seed of seeds) {
  const first = generateCandidate(seed)
  const second = generateCandidate(seed)
  assert(JSON.stringify(first) === JSON.stringify(second), `${seed}: deterministic generation`)
  assert(first.goals.length >= 2, `${seed}: multiple goals`)
  assert(Boolean(first.generatorMetadata), `${seed}: generator metadata`)

  const metadata = first.generatorMetadata
  if (!metadata) throw new Error(`${seed}: metadata missing`)

  for (const goal of first.goals) {
    const analysis = metadata.goalAnalysis.find((item) => item.goalId === goal.id)
    assert(Boolean(analysis), `${seed}/${goal.id}: analysis exists`)
    assert(
      (analysis?.knownSolutionCount ?? 0) >= 1,
      `${seed}/${goal.id}: known solution exists`,
    )
    assert(
      (analysis?.minKnownSteps ?? 0) >= 2,
      `${seed}/${goal.id}: no trivial one-step known solution`,
    )
    const witness = metadata.witnesses.find((item) => item.goalId === goal.id)
    assert(Boolean(witness), `${seed}/${goal.id}: witness exists`)
    if (!witness) continue

    const result = simulateFormula(first, witness.formulas)
    assert(result.status === 'success', `${seed}/${goal.id}: witness succeeds`)
    assert(
      result.reachedGoalId === goal.id,
      `${seed}/${goal.id}: first goal hit is expected goal`,
    )
    assert(
      result.visitedRequired.length === first.required.length,
      `${seed}/${goal.id}: required cells visited`,
    )
  }
}

console.log(
  `Generator validation passed: ${seeds.length} seeds, ${catalog.length} formula pairs.`,
)

function assert(condition: boolean, label: string): void {
  if (!condition) throw new Error(`Validation failed: ${label}`)
}
