export type Point = {
  x: number
  y: number
}

export type ExpressionTier = 'easy' | 'normal' | 'hard'

export type FormulaPair = {
  xNext: string
  yNext: string
}

export type GoalDefinition = {
  id: string
  label: string
  position: Point
  difficulty?: ExpressionTier
  nextStageId?: string
}

export type WitnessFormula = {
  goalId: string
  formulas: FormulaPair
  expressionTier: ExpressionTier
  steps: number
  path: Point[]
  observedCycleLength?: number
}

export type GoalAnalysis = {
  goalId: string
  knownSolutionCount: number
  minKnownExpressionTier: ExpressionTier
  minKnownSteps: number
  representativeWitness: FormulaPair
  stepSlack: number
}

export type GeneratorMetadata = {
  seed: string
  witnesses: WitnessFormula[]
  goalAnalysis: GoalAnalysis[]
  requiredCount: number
  blockedCount: number
}

export type StageDefinition = {
  id: string
  width: number
  height: number
  start: Point
  blocked: Point[]
  required: Point[]
  stepLimit: number
  goals: GoalDefinition[]
  generatorMetadata?: GeneratorMetadata
}

export function pointKey(point: Point): string {
  return `${point.x},${point.y}`
}

export function samePoint(left: Point, right: Point): boolean {
  return left.x === right.x && left.y === right.y
}

export function isPointInList(point: Point, points: Point[]): boolean {
  return points.some((candidate) => samePoint(point, candidate))
}

export function findGoalAtPoint(
  point: Point,
  goals: GoalDefinition[],
): GoalDefinition | undefined {
  return goals.find((goal) => samePoint(point, goal.position))
}

