import './style.css'
import { compileExpression, ExpressionError } from './expression'

type Point = {
  x: number
  y: number
}

type GameStatus = 'ready' | 'running' | 'success' | 'failed'

type Stage = {
  width: number
  height: number
  start: Point
  goal: Point
  blocked: Point[]
  required: Point[]
  stepLimit: number
}

const ANIMATION_DELAY_MS = 280

const STAGE: Stage = {
  width: 8,
  height: 8,
  start: { x: 0, y: 0 },
  goal: { x: 7, y: 3 },
  blocked: [
    { x: 2, y: 0 },
    { x: 3, y: 0 },
    { x: 4, y: 0 },
    { x: 1, y: 2 },
    { x: 2, y: 2 },
    { x: 3, y: 2 },
    { x: 4, y: 3 },
    { x: 5, y: 3 },
    { x: 6, y: 4 },
    { x: 7, y: 4 },
    { x: 0, y: 5 },
    { x: 1, y: 5 },
    { x: 4, y: 6 },
    { x: 5, y: 6 },
  ],
  required: [
    { x: 2, y: 1 },
    { x: 5, y: 2 },
  ],
  stepLimit: 20,
}

const app = document.querySelector<HTMLDivElement>('#app')

if (!app) {
  throw new Error('App root was not found')
}

app.innerHTML = `
  <main class="game-shell">
    <header class="hero">
      <div>
        <p class="eyebrow">RECURRENCE PUZZLE / MVP 01</p>
        <h1>軌道を、<span>設計せよ。</span></h1>
        <p class="lead">漸化式だけを操って、すべての中継点を通り Goal へ。</p>
      </div>
      <div class="mission-chip">
        <span>MISSION</span>
        <strong>Checkpoint × ${STAGE.required.length}</strong>
        <small>within ${STAGE.stepLimit} steps</small>
      </div>
    </header>

    <section class="play-area" aria-label="ゲーム画面">
      <div class="board-panel panel">
        <div class="panel-heading">
          <div>
            <p class="panel-kicker">FIELD / 8 × 8</p>
            <h2>Orbit Grid</h2>
          </div>
          <div class="coordinate-note">x → &nbsp; y ↓</div>
        </div>

        <div class="board-wrap">
          <div id="board" class="board" role="grid" aria-label="8 × 8 のゲーム盤"></div>
        </div>

        <div class="legend" aria-label="凡例">
          <span><i class="legend-mark start"></i>Start</span>
          <span><i class="legend-mark goal"></i>Goal</span>
          <span><i class="legend-mark blocked"></i>Blocked</span>
          <span><i class="legend-mark required"></i>Required</span>
          <span><i class="legend-mark trail"></i>Trail</span>
        </div>
      </div>

      <aside class="control-panel panel">
        <div class="panel-heading compact">
          <div>
            <p class="panel-kicker">PROGRAM</p>
            <h2>Recurrence Console</h2>
          </div>
          <span class="live-dot" aria-hidden="true"></span>
        </div>

        <form id="formula-form" class="formula-form">
          <label class="formula-row">
            <span>x<sub>n+1</sub> =</span>
            <input
              id="x-formula"
              name="x-formula"
              value="x + 1"
              maxlength="120"
              autocomplete="off"
              spellcheck="false"
              aria-label="x の漸化式"
            />
          </label>
          <label class="formula-row">
            <span>y<sub>n+1</sub> =</span>
            <input
              id="y-formula"
              name="y-formula"
              value="y + n % 2"
              maxlength="120"
              autocomplete="off"
              spellcheck="false"
              aria-label="y の漸化式"
            />
          </label>
          <p class="syntax-help">allowed: x &nbsp;y &nbsp;n &nbsp;integer &nbsp;+ − × % ( )</p>

          <div class="actions">
            <button id="run-button" class="button primary" type="submit">
              <span class="button-icon">▶</span> Run Orbit
            </button>
            <button id="reset-button" class="button secondary" type="button">
              Reset
            </button>
          </div>
        </form>

        <section class="telemetry" aria-live="polite" aria-atomic="true">
          <div class="status-line">
            <span>STATUS</span>
            <strong id="status-badge" class="status-badge ready">READY</strong>
          </div>
          <div class="metrics">
            <div>
              <span>STEP</span>
              <strong id="step-value">00 <small>/ ${STAGE.stepLimit}</small></strong>
            </div>
            <div>
              <span>POSITION</span>
              <strong id="position-value">(0, 0)</strong>
            </div>
          </div>
          <div class="checkpoint-progress">
            <div class="checkpoint-label">
              <span>REQUIRED CELLS</span>
              <strong id="checkpoint-count">0 / ${STAGE.required.length}</strong>
            </div>
            <div id="checkpoint-dots" class="checkpoint-dots"></div>
          </div>
          <p id="message" class="message">式を書き換えて軌道を試してください。</p>
        </section>

        <div class="rules-note">
          <span>GOAL CONDITION</span>
          <p>◆ をすべて回収してから Goal に到達</p>
        </div>
      </aside>
    </section>
  </main>
`

const board = getElement<HTMLDivElement>('board')
const formulaForm = getElement<HTMLFormElement>('formula-form')
const xFormulaInput = getElement<HTMLInputElement>('x-formula')
const yFormulaInput = getElement<HTMLInputElement>('y-formula')
const runButton = getElement<HTMLButtonElement>('run-button')
const resetButton = getElement<HTMLButtonElement>('reset-button')
const statusBadge = getElement<HTMLElement>('status-badge')
const stepValue = getElement<HTMLElement>('step-value')
const positionValue = getElement<HTMLElement>('position-value')
const checkpointCount = getElement<HTMLElement>('checkpoint-count')
const checkpointDots = getElement<HTMLElement>('checkpoint-dots')
const message = getElement<HTMLElement>('message')

let currentPosition: Point = { ...STAGE.start }
let currentStep = 0
let status: GameStatus = 'ready'
let statusMessage = '式を書き換えて軌道を試してください。'
let runGeneration = 0
let visited = new Map<string, number>([[pointKey(STAGE.start), 0]])
let visitedRequired = new Set<string>()

formulaForm.addEventListener('submit', (event) => {
  event.preventDefault()
  void runGame()
})

resetButton.addEventListener('click', () => {
  resetGame()
})

render()

async function runGame(): Promise<void> {
  if (status === 'running') {
    return
  }

  resetGame()
  const generation = runGeneration
  let calculateX: ReturnType<typeof compileExpression>
  let calculateY: ReturnType<typeof compileExpression>

  try {
    calculateX = compileExpression(xFormulaInput.value)
    calculateY = compileExpression(yFormulaInput.value)
  } catch (error) {
    finishWithFailure(toErrorMessage(error, '式を解析できません'))
    return
  }

  status = 'running'
  statusMessage = '軌道を計算しています…'
  render()

  while (currentStep < STAGE.stepLimit) {
    await delay(ANIMATION_DELAY_MS)

    if (generation !== runGeneration) {
      return
    }

    const variables = {
      x: currentPosition.x,
      y: currentPosition.y,
      n: currentStep,
    }

    let nextPosition: Point
    try {
      nextPosition = {
        x: calculateX(variables),
        y: calculateY(variables),
      }
    } catch (error) {
      finishWithFailure(toErrorMessage(error, '式を計算できません'))
      return
    }

    currentStep += 1
    currentPosition = nextPosition

    if (!isInsideGrid(currentPosition)) {
      finishWithFailure(
        `グリッド外の (${currentPosition.x}, ${currentPosition.y}) に出ました。`,
      )
      return
    }

    visited.set(pointKey(currentPosition), currentStep)

    if (isPointInList(currentPosition, STAGE.blocked)) {
      render()
      finishWithFailure('通行禁止マスに入りました。')
      return
    }

    if (isPointInList(currentPosition, STAGE.required)) {
      visitedRequired.add(pointKey(currentPosition))
    }

    if (samePoint(currentPosition, STAGE.goal)) {
      if (visitedRequired.size === STAGE.required.length) {
        status = 'success'
        statusMessage = `軌道完成。${currentStep} steps で Goal に到達しました！`
        render()
        return
      }

      const remaining = STAGE.required.length - visitedRequired.size
      finishWithFailure(`未通過の必須マスが ${remaining} 個あります。`)
      return
    }

    statusMessage = `n = ${currentStep} — 次の座標を計算中`
    render()
  }

  finishWithFailure(`step 上限 (${STAGE.stepLimit}) に達しました。`)
}

function resetGame(): void {
  runGeneration += 1
  currentPosition = { ...STAGE.start }
  currentStep = 0
  status = 'ready'
  statusMessage = '式を書き換えて軌道を試してください。'
  visited = new Map([[pointKey(STAGE.start), 0]])
  visitedRequired = new Set()
  render()
}

function finishWithFailure(reason: string): void {
  status = 'failed'
  statusMessage = reason
  render()
}

function render(): void {
  renderBoard()
  renderTelemetry()

  const isRunning = status === 'running'
  runButton.disabled = isRunning
  xFormulaInput.disabled = isRunning
  yFormulaInput.disabled = isRunning
  runButton.innerHTML = isRunning
    ? '<span class="button-icon spinner">◌</span> Running'
    : '<span class="button-icon">▶</span> Run Orbit'
}

function renderBoard(): void {
  const cells: string[] = []

  for (let y = 0; y < STAGE.height; y += 1) {
    for (let x = 0; x < STAGE.width; x += 1) {
      const point = { x, y }
      const key = pointKey(point)
      const isStart = samePoint(point, STAGE.start)
      const isGoal = samePoint(point, STAGE.goal)
      const isBlocked = isPointInList(point, STAGE.blocked)
      const isRequired = isPointInList(point, STAGE.required)
      const isRequiredDone = visitedRequired.has(key)
      const isVisited = visited.has(key)
      const isCurrent = samePoint(point, currentPosition) && isInsideGrid(currentPosition)
      const cellClasses = [
        'cell',
        isStart && 'cell-start',
        isGoal && 'cell-goal',
        isBlocked && 'cell-blocked',
        isRequired && 'cell-required',
        isRequiredDone && 'cell-required-done',
        isVisited && 'cell-visited',
        isCurrent && 'cell-current',
      ]
        .filter(Boolean)
        .join(' ')

      const marker = isStart
        ? '<span class="cell-symbol">S</span>'
        : isGoal
          ? '<span class="cell-symbol">G</span>'
          : isBlocked
            ? '<span class="blocked-mark"></span>'
            : isRequired
              ? '<span class="required-mark">◆</span>'
              : ''

      const visitStep = visited.get(key)
      const trail =
        isVisited && !isCurrent
          ? `<span class="trail-step">${String(visitStep).padStart(2, '0')}</span>`
          : ''
      const currentMarker = isCurrent
        ? '<span class="runner" aria-hidden="true"></span>'
        : ''

      cells.push(`
        <div
          class="${cellClasses}"
          role="gridcell"
          aria-label="座標 (${x}, ${y})${cellDescription(point)}"
          data-x="${x}"
          data-y="${y}"
        >
          <span class="coordinate">${x},${y}</span>
          ${marker}
          ${trail}
          ${currentMarker}
        </div>
      `)
    }
  }

  board.innerHTML = cells.join('')
}

function renderTelemetry(): void {
  statusBadge.className = `status-badge ${status}`
  statusBadge.textContent = status.toUpperCase()
  stepValue.innerHTML = `${String(currentStep).padStart(2, '0')} <small>/ ${STAGE.stepLimit}</small>`
  positionValue.textContent = `(${currentPosition.x}, ${currentPosition.y})`
  checkpointCount.textContent = `${visitedRequired.size} / ${STAGE.required.length}`
  message.textContent = statusMessage
  message.className = `message ${status}`

  checkpointDots.innerHTML = STAGE.required
    .map((point, index) => {
      const done = visitedRequired.has(pointKey(point))
      return `<span class="checkpoint-dot ${done ? 'done' : ''}" title="Required ${index + 1}: (${point.x}, ${point.y})">${done ? '✓' : index + 1}</span>`
    })
    .join('')
}

function cellDescription(point: Point): string {
  if (samePoint(point, STAGE.start)) return ' Start'
  if (samePoint(point, STAGE.goal)) return ' Goal'
  if (isPointInList(point, STAGE.blocked)) return ' 通行禁止'
  if (isPointInList(point, STAGE.required)) return ' 必須通過'
  return ''
}

function isInsideGrid(point: Point): boolean {
  return (
    point.x >= 0 &&
    point.x < STAGE.width &&
    point.y >= 0 &&
    point.y < STAGE.height
  )
}

function isPointInList(point: Point, points: Point[]): boolean {
  return points.some((candidate) => samePoint(point, candidate))
}

function samePoint(left: Point, right: Point): boolean {
  return left.x === right.x && left.y === right.y
}

function pointKey(point: Point): string {
  return `${point.x},${point.y}`
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ExpressionError || error instanceof Error) {
    return `${fallback}: ${error.message}`
  }

  return fallback
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) {
    throw new Error(`#${id} was not found`)
  }
  return element as T
}
