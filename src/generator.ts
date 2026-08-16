import { compileExpression } from './expression.js'
import { simulateFormula } from './simulation.js'
import {
  pointKey,
  type ExpressionTier,
  type FormulaPair,
  type GoalAnalysis,
  type Point,
  type StageDefinition,
  type WitnessFormula,
} from './stage.js'

export type FormulaCandidate = FormulaPair & {
  tier: ExpressionTier
}

type OpenRoute = {
  candidate: FormulaCandidate
  path: Point[]
  endpoint: Point
  steps: number
  observedCycleLength?: number
}

const BOARD_SIZE = 4
const TRACE_LIMIT = 8
const TIER_RANK: Record<ExpressionTier, number> = {
  easy: 0,
  normal: 1,
  hard: 2,
}

export function generateCandidate(seed: string): StageDefinition {
  const normalizedSeed = seed.trim() || 'rrg-001'
  const random = createSeededRandom(normalizedSeed)
  const start = {
    x: randomInteger(random, 0, BOARD_SIZE - 1),
    y: randomInteger(random, 0, BOARD_SIZE - 1),
  }
  const catalog = shuffle(buildFormulaCatalog(), random)
  const oneStepReachable = findOneStepReachablePoints(start, catalog)
  const routes = catalog
    .map((candidate) => traceOpenBoard(start, candidate))
    .filter((route): route is OpenRoute => route !== undefined)
    .filter((route) => !oneStepReachable.has(pointKey(route.endpoint)))
  const desiredGoalCount = random() < 0.35 ? 3 : 2
  const pickedRoutes = pickDistinctRoutes(routes, desiredGoalCount)

  if (pickedRoutes.length < 2) {
    throw new Error(`seed「${normalizedSeed}」では複数の有効軌道を生成できませんでした`)
  }

  const goalPositions = pickedRoutes.map((route) => route.endpoint)
  const commonPathCells = findCommonPathCells(pickedRoutes, start, goalPositions)
  const required =
    commonPathCells.length > 0 && random() < 0.7
      ? [pickRandom(commonPathCells, random)]
      : []
  const witnessSteps = pickedRoutes.map((route) => route.steps)
  const stepLimit = Math.min(10, Math.max(...witnessSteps) + randomInteger(random, 1, 3))
  const protectedKeys = new Set([
    pointKey(start),
    ...goalPositions.map(pointKey),
    ...required.map(pointKey),
    ...pickedRoutes.flatMap((route) => route.path.map(pointKey)),
  ])
  const blocked = shuffle(allBoardPoints(), random)
    .filter((point) => !protectedKeys.has(pointKey(point)))
    .slice(0, randomInteger(random, 1, 2))
  const goals = pickedRoutes.map((route, index) => ({
    id: `goal-${String.fromCharCode(97 + index)}`,
    label: String.fromCharCode(65 + index),
    position: route.endpoint,
  }))
  const baseStage: StageDefinition = {
    id: `candidate-${slugSeed(normalizedSeed)}-${hashSeed(normalizedSeed).toString(16)}`,
    width: BOARD_SIZE,
    height: BOARD_SIZE,
    start,
    blocked,
    required,
    stepLimit,
    goals,
  }
  const witnessFormulas: WitnessFormula[] = pickedRoutes.map((route, index) => ({
    goalId: goals[index].id,
    formulas: {
      xNext: route.candidate.xNext,
      yNext: route.candidate.yNext,
    },
    expressionTier: route.candidate.tier,
    steps: route.steps,
    path: route.path,
    observedCycleLength: route.observedCycleLength,
  }))

  for (const witness of witnessFormulas) {
    const result = simulateFormula(baseStage, witness.formulas)
    if (result.status !== 'success' || result.reachedGoalId !== witness.goalId) {
      throw new Error(`witness が ${witness.goalId} に到達しません`)
    }
  }

  const goalAnalysis = analyzeKnownSolutions(baseStage, buildFormulaCatalog())
  const analyzedGoals = goals.map((goal) => {
    const analysis = goalAnalysis.find((item) => item.goalId === goal.id)
    return {
      ...goal,
      difficulty: analysis
        ? classifyGoalDifficulty(
            analysis.minKnownExpressionTier,
            required.length,
            analysis.stepSlack,
          )
        : ('hard' as const),
    }
  })

  return {
    ...baseStage,
    goals: analyzedGoals,
    generatorMetadata: {
      seed: normalizedSeed,
      witnesses: witnessFormulas,
      goalAnalysis,
      requiredCount: required.length,
      blockedCount: blocked.length,
    },
  }
}

export function buildFormulaCatalog(): FormulaCandidate[] {
  const candidates: FormulaCandidate[] = []
  const smallConstants = [-1, 0, 1]

  for (const xOffset of smallConstants) {
    for (const yOffset of smallConstants) {
      if (xOffset === 0 && yOffset === 0) continue
      candidates.push({
        xNext: offsetExpression('x', xOffset),
        yNext: offsetExpression('y', yOffset),
        tier: 'easy',
      })
    }
  }

  for (const constant of [-1, 0, 1]) {
    for (const drift of [-1, 1]) {
      candidates.push(
        {
          xNext: offsetExpression('x', drift),
          yNext: offsetExpression('y + n', constant),
          tier: 'normal',
        },
        {
          xNext: offsetExpression('x + n', constant),
          yNext: offsetExpression('y', drift),
          tier: 'normal',
        },
        {
          xNext: offsetExpression('x - n', constant),
          yNext: offsetExpression('y', drift),
          tier: 'normal',
        },
        {
          xNext: offsetExpression('x', drift),
          yNext: offsetExpression('y - n', constant),
          tier: 'normal',
        },
      )
    }
  }

  for (const modulus of [2, 3, 4]) {
    for (const drift of [-1, 1]) {
      candidates.push(
        {
          xNext: offsetExpression('x', drift),
          yNext: `y + n % ${modulus}`,
          tier: 'hard',
        },
        {
          xNext: `x + n % ${modulus}`,
          yNext: offsetExpression('y', drift),
          tier: 'hard',
        },
        {
          xNext: offsetExpression('x', drift),
          yNext: `y - n % ${modulus}`,
          tier: 'hard',
        },
        {
          xNext: `x - n % ${modulus}`,
          yNext: offsetExpression('y', drift),
          tier: 'hard',
        },
      )
    }
  }

  for (const xOffset of [-1, 0, 1]) {
    for (const yOffset of [-1, 0, 1]) {
      candidates.push({
        xNext: offsetExpression('y', xOffset),
        yNext: offsetExpression('x', yOffset),
        tier: 'hard',
      })
    }
  }

  return deduplicateCandidates(candidates)
}

export function analyzeKnownSolutions(
  stage: StageDefinition,
  catalog: FormulaCandidate[],
): GoalAnalysis[] {
  return stage.goals.map((goal) => {
    const solutions = catalog
      .map((candidate) => ({
        candidate,
        result: simulateFormula(stage, candidate),
      }))
      .filter(
        ({ result }) =>
          result.status === 'success' && result.reachedGoalId === goal.id,
      )
      .sort((left, right) => {
        const tierDifference =
          TIER_RANK[left.candidate.tier] - TIER_RANK[right.candidate.tier]
        return tierDifference || left.result.steps - right.result.steps
      })

    if (solutions.length === 0) {
      throw new Error(`${goal.id} の既知解が見つかりません`)
    }

    const minSteps = Math.min(...solutions.map(({ result }) => result.steps))
    const representative = solutions[0]
    return {
      goalId: goal.id,
      knownSolutionCount: solutions.length,
      minKnownExpressionTier: representative.candidate.tier,
      minKnownSteps: minSteps,
      representativeWitness: {
        xNext: representative.candidate.xNext,
        yNext: representative.candidate.yNext,
      },
      stepSlack: stage.stepLimit - minSteps,
    }
  })
}

export function nextSeed(seed: string): string {
  const match = seed.match(/^(.*?)(\d+)$/)
  if (!match) return `${seed || 'rrg'}-1`
  const nextNumber = String(Number(match[2]) + 1).padStart(match[2].length, '0')
  return `${match[1]}${nextNumber}`
}

function traceOpenBoard(
  start: Point,
  candidate: FormulaCandidate,
): OpenRoute | undefined {
  const calculateX = compileExpression(candidate.xNext)
  const calculateY = compileExpression(candidate.yNext)
  const path = [{ ...start }]
  const seenAt = new Map<string, number>([[pointKey(start), 0]])
  let observedCycleLength: number | undefined
  let current = { ...start }

  for (let n = 0; n < TRACE_LIMIT; n += 1) {
    const variables = { x: current.x, y: current.y, n }
    const next = { x: calculateX(variables), y: calculateY(variables) }
    if (!isInsideOpenBoard(next)) break

    current = next
    path.push({ ...current })
    const key = pointKey(current)
    const previous = seenAt.get(key)
    if (previous !== undefined && observedCycleLength === undefined) {
      observedCycleLength = n + 1 - previous
    } else if (previous === undefined) {
      seenAt.set(key, n + 1)
    }
  }

  const endpoint = path.at(-1)
  if (!endpoint || path.length < 3) return undefined
  const uniqueKeys = new Set(path.map(pointKey))
  if (uniqueKeys.size < 3) return undefined
  if (path.slice(0, -1).some((point) => pointKey(point) === pointKey(endpoint))) {
    return undefined
  }

  return {
    candidate,
    path,
    endpoint,
    steps: path.length - 1,
    observedCycleLength,
  }
}

function findOneStepReachablePoints(
  start: Point,
  catalog: FormulaCandidate[],
): Set<string> {
  const points = new Set<string>()
  for (const candidate of catalog) {
    const variables = { x: start.x, y: start.y, n: 0 }
    const point = {
      x: compileExpression(candidate.xNext)(variables),
      y: compileExpression(candidate.yNext)(variables),
    }
    if (isInsideOpenBoard(point)) points.add(pointKey(point))
  }
  return points
}

function pickDistinctRoutes(routes: OpenRoute[], count: number): OpenRoute[] {
  const picked: OpenRoute[] = []
  const usedTiers = new Set<ExpressionTier>()

  while (picked.length < count) {
    const compatible = routes.filter(
      (route) => !picked.includes(route) && isCompatibleRoute(route, picked),
    )
    if (compatible.length === 0) break
    const next =
      compatible.find((route) => !usedTiers.has(route.candidate.tier)) ?? compatible[0]
    picked.push(next)
    usedTiers.add(next.candidate.tier)
  }

  return picked
}

function isCompatibleRoute(candidate: OpenRoute, picked: OpenRoute[]): boolean {
  const endpointKey = pointKey(candidate.endpoint)
  return picked.every((existing) => {
    const existingEndpointKey = pointKey(existing.endpoint)
    const candidateEarlyKeys = candidate.path.slice(0, -1).map(pointKey)
    const existingEarlyKeys = existing.path.slice(0, -1).map(pointKey)
    return (
      endpointKey !== existingEndpointKey &&
      !candidateEarlyKeys.includes(existingEndpointKey) &&
      !existingEarlyKeys.includes(endpointKey) &&
      routeSignature(candidate.path) !== routeSignature(existing.path)
    )
  })
}

function findCommonPathCells(
  routes: OpenRoute[],
  start: Point,
  goals: Point[],
): Point[] {
  const excluded = new Set([pointKey(start), ...goals.map(pointKey)])
  const firstPath = routes[0].path
  return firstPath.filter((point) => {
    const key = pointKey(point)
    return (
      !excluded.has(key) &&
      routes.every((route) => route.path.some((item) => pointKey(item) === key))
    )
  })
}

function classifyGoalDifficulty(
  minimumTier: ExpressionTier,
  requiredCount: number,
  stepSlack: number,
): ExpressionTier {
  let score = TIER_RANK[minimumTier]
  if (requiredCount > 0 && stepSlack <= 1) score += 1
  if (requiredCount >= 2) score += 1
  return (['easy', 'normal', 'hard'] as const)[Math.min(score, 2)]
}

function offsetExpression(base: string, offset: number): string {
  if (offset === 0) return base
  return offset > 0 ? `${base} + ${offset}` : `${base} - ${Math.abs(offset)}`
}

function deduplicateCandidates(candidates: FormulaCandidate[]): FormulaCandidate[] {
  const seen = new Set<string>()
  return candidates.filter((candidate) => {
    const key = `${candidate.xNext}|${candidate.yNext}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function routeSignature(path: Point[]): string {
  return path.map(pointKey).join('>')
}

function allBoardPoints(): Point[] {
  const points: Point[] = []
  for (let y = 0; y < BOARD_SIZE; y += 1) {
    for (let x = 0; x < BOARD_SIZE; x += 1) points.push({ x, y })
  }
  return points
}

function isInsideOpenBoard(point: Point): boolean {
  return point.x >= 0 && point.x < BOARD_SIZE && point.y >= 0 && point.y < BOARD_SIZE
}

function createSeededRandom(seed: string): () => number {
  let state = hashSeed(seed)
  return () => {
    state += 0x6d2b79f5
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function hashSeed(seed: string): number {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function randomInteger(random: () => number, minimum: number, maximum: number): number {
  return Math.floor(random() * (maximum - minimum + 1)) + minimum
}

function pickRandom<T>(items: T[], random: () => number): T {
  return items[randomInteger(random, 0, items.length - 1)]
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = randomInteger(random, 0, index)
    ;[copy[index], copy[target]] = [copy[target], copy[index]]
  }
  return copy
}

function slugSeed(seed: string): string {
  return seed.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'seed'
}
