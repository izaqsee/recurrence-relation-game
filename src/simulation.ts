import { compileExpression, ExpressionError } from './expression.js'
import {
  findGoalAtPoint,
  isPointInList,
  pointKey,
  type FormulaPair,
  type Point,
  type StageDefinition,
} from './stage.js'

export type SimulationResult = {
  status: 'success' | 'failed'
  reason: string
  steps: number
  position: Point
  path: Point[]
  visitedRequired: string[]
  reachedGoalId?: string
  observedCycleLength?: number
}

export function simulateFormula(
  stage: StageDefinition,
  formulas: FormulaPair,
): SimulationResult {
  let calculateX: ReturnType<typeof compileExpression>
  let calculateY: ReturnType<typeof compileExpression>

  try {
    calculateX = compileExpression(formulas.xNext)
    calculateY = compileExpression(formulas.yNext)
  } catch (error) {
    return failureResult(
      stage.start,
      0,
      [stage.start],
      new Set(),
      toErrorMessage(error, '式を解析できません'),
    )
  }

  let current = { ...stage.start }
  const path = [{ ...stage.start }]
  const requiredVisited = new Set<string>()
  const firstSeenAt = new Map<string, number>([[pointKey(current), 0]])
  let observedCycleLength: number | undefined

  for (let n = 0; n < stage.stepLimit; n += 1) {
    let next: Point

    try {
      const variables = { x: current.x, y: current.y, n }
      next = {
        x: calculateX(variables),
        y: calculateY(variables),
      }
    } catch (error) {
      return failureResult(
        current,
        n,
        path,
        requiredVisited,
        toErrorMessage(error, '式を計算できません'),
        undefined,
        observedCycleLength,
      )
    }

    const step = n + 1
    current = next

    if (!isInsideGrid(current, stage)) {
      return failureResult(
        current,
        step,
        path,
        requiredVisited,
        `グリッド外の (${current.x}, ${current.y}) に出ました。`,
        undefined,
        observedCycleLength,
      )
    }

    path.push({ ...current })
    const key = pointKey(current)
    const previousStep = firstSeenAt.get(key)
    if (previousStep !== undefined && observedCycleLength === undefined) {
      observedCycleLength = step - previousStep
    } else if (previousStep === undefined) {
      firstSeenAt.set(key, step)
    }

    if (isPointInList(current, stage.blocked)) {
      return failureResult(
        current,
        step,
        path,
        requiredVisited,
        '通行禁止マスに入りました。',
        undefined,
        observedCycleLength,
      )
    }

    if (isPointInList(current, stage.required)) {
      requiredVisited.add(key)
    }

    const goal = findGoalAtPoint(current, stage.goals)
    if (goal) {
      if (requiredVisited.size !== stage.required.length) {
        const remaining = stage.required.length - requiredVisited.size
        return failureResult(
          current,
          step,
          path,
          requiredVisited,
          `GOAL ${goal.label} に到達しましたが、未通過の必須マスが ${remaining} 個あります。`,
          goal.id,
          observedCycleLength,
        )
      }

      return {
        status: 'success',
        reason: `GOAL ${goal.label} reached`,
        steps: step,
        position: current,
        path,
        visitedRequired: [...requiredVisited],
        reachedGoalId: goal.id,
        observedCycleLength,
      }
    }
  }

  return failureResult(
    current,
    stage.stepLimit,
    path,
    requiredVisited,
    `step 上限 (${stage.stepLimit}) に達しました。`,
    undefined,
    observedCycleLength,
  )
}

export function isInsideGrid(point: Point, stage: StageDefinition): boolean {
  return (
    point.x >= 0 &&
    point.x < stage.width &&
    point.y >= 0 &&
    point.y < stage.height
  )
}

function failureResult(
  position: Point,
  steps: number,
  path: Point[],
  visitedRequired: Set<string>,
  reason: string,
  reachedGoalId?: string,
  observedCycleLength?: number,
): SimulationResult {
  return {
    status: 'failed',
    reason,
    steps,
    position,
    path,
    visitedRequired: [...visitedRequired],
    reachedGoalId,
    observedCycleLength,
  }
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ExpressionError || error instanceof Error) {
    return `${fallback}: ${error.message}`
  }

  return fallback
}

