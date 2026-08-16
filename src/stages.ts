import type { StageDefinition } from './stage.js'

export const PRODUCTION_STAGE: StageDefinition = {
  id: 'crossroads-01',
  width: 4,
  height: 4,
  start: { x: 0, y: 0 },
  blocked: [
    { x: 0, y: 2 },
    { x: 2, y: 2 },
    { x: 1, y: 3 },
  ],
  required: [{ x: 1, y: 0 }],
  stepLimit: 6,
  goals: [
    {
      id: 'goal-a',
      label: 'A',
      position: { x: 3, y: 0 },
      difficulty: 'easy',
      nextStageId: 'future-a',
    },
    {
      id: 'goal-b',
      label: 'B',
      position: { x: 3, y: 1 },
      difficulty: 'hard',
      nextStageId: 'future-b',
    },
  ],
}

