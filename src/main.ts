import './style.css'
import { buildFormulaCatalog, generateCandidate, nextSeed } from './generator.js'
import { simulateFormula } from './simulation.js'
import {
  findGoalAtPoint,
  isPointInList,
  pointKey,
  samePoint,
  type FormulaPair,
  type GoalDefinition,
  type Point,
  type StageDefinition,
} from './stage.js'
import { PRODUCTION_STAGE } from './stages.js'

type GameStatus = 'ready' | 'running' | 'success' | 'failed'

type GameplayOptions = {
  curatorCandidate?: boolean
  onBack?: () => void
}

const ANIMATION_DELAY_MS = 280
const APPROVED_STORAGE_KEY = 'recurrence-runner-approved-stages-v1'
const FORMULA_CATALOG_SIZE = buildFormulaCatalog().length
const appElement = document.querySelector<HTMLDivElement>('#app')

if (!appElement) throw new Error('App root was not found')
const app: HTMLDivElement = appElement

const query = new URLSearchParams(window.location.search)
if (query.get('mode') === 'generator') {
  mountCurator(query.get('seed') ?? 'rrg-001')
} else {
  mountGameplay(PRODUCTION_STAGE)
}

function mountGameplay(stage: StageDefinition, options: GameplayOptions = {}): void {
  const defaultFormulas = getDefaultFormulas(stage)
  app.innerHTML = `
    <main class="game-shell">
      ${
        options.curatorCandidate
          ? `<div class="dev-banner">
              <span>DEV PLAYTEST / ${escapeHtml(stage.generatorMetadata?.seed ?? stage.id)}</span>
              <button id="back-to-curator" type="button">← Back to curator</button>
            </div>`
          : ''
      }
      <header class="hero">
        <div>
          <p class="eyebrow">RECURRENCE PUZZLE / 4 × 4</p>
          <h1>軌道を、<span>設計せよ。</span></h1>
          <p class="lead">分岐命令なし。最初に触れた Goal が、この軌道の行き先になる。</p>
        </div>
        <div class="hero-actions">
          ${
            options.curatorCandidate
              ? ''
              : '<a class="dev-link" href="?mode=generator">DEV CURATOR →</a>'
          }
          <div class="mission-chip">
            <span>MISSION</span>
            <strong>Goal × ${stage.goals.length}</strong>
            <small>first hit / ${stage.stepLimit} steps</small>
          </div>
        </div>
      </header>

      <section class="play-area" aria-label="ゲーム画面">
        <div class="board-panel panel">
          <div class="panel-heading">
            <div>
              <p class="panel-kicker">FIELD / ${stage.width} × ${stage.height}</p>
              <h2>Orbit Grid</h2>
            </div>
            <div class="coordinate-note">x → &nbsp; y ↓</div>
          </div>
          <div class="board-wrap">
            <div id="board" class="board" role="grid" aria-label="${stage.width} × ${stage.height} のゲーム盤"></div>
          </div>
          <div class="legend" aria-label="凡例">
            <span><i class="legend-mark start"></i>Start</span>
            ${stage.goals.map((goal, index) => `<span><i class="legend-mark goal goal-${index % 3}"></i>Goal ${escapeHtml(goal.label)}</span>`).join('')}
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
              <input id="x-formula" value="${escapeHtml(defaultFormulas.xNext)}" maxlength="120" autocomplete="off" spellcheck="false" aria-label="x の漸化式" />
            </label>
            <label class="formula-row">
              <span>y<sub>n+1</sub> =</span>
              <input id="y-formula" value="${escapeHtml(defaultFormulas.yNext)}" maxlength="120" autocomplete="off" spellcheck="false" aria-label="y の漸化式" />
            </label>
            <p class="syntax-help">allowed: x &nbsp;y &nbsp;n &nbsp;integer &nbsp;+ − × % ( ) &nbsp;/ no branching</p>
            <div class="actions">
              <button id="run-button" class="button primary" type="submit"><span class="button-icon">▶</span> Run Orbit</button>
              <button id="reset-button" class="button secondary" type="button">Reset</button>
            </div>
          </form>

          <section class="telemetry" aria-live="polite" aria-atomic="true">
            <div class="status-line"><span>STATUS</span><strong id="status-badge" class="status-badge ready">READY</strong></div>
            <div class="metrics">
              <div><span>STEP</span><strong id="step-value">00 <small>/ ${stage.stepLimit}</small></strong></div>
              <div><span>POSITION</span><strong id="position-value">(${stage.start.x}, ${stage.start.y})</strong></div>
            </div>
            <div class="checkpoint-progress">
              <div class="checkpoint-label"><span>REQUIRED CELLS</span><strong id="checkpoint-count">0 / ${stage.required.length}</strong></div>
              <div id="checkpoint-dots" class="checkpoint-dots"></div>
            </div>
            <p id="message" class="message">式を書き換えて、どの Goal に届くか試してください。</p>
          </section>
          <div class="rules-note">
            <span>CORE RULE</span>
            <p>recurrence relation itself is the program — first Goal hit wins.</p>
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

  board.style.setProperty('--board-size', String(stage.width))

  let currentPosition: Point = { ...stage.start }
  let currentStep = 0
  let status: GameStatus = 'ready'
  let statusMessage = '式を書き換えて、どの Goal に届くか試してください。'
  let runGeneration = 0
  let visited = new Map<string, number>([[pointKey(stage.start), 0]])
  let visitedRequired = new Set<string>()

  formulaForm.addEventListener('submit', (event) => {
    event.preventDefault()
    void runGame()
  })
  resetButton.addEventListener('click', resetGame)
  document.getElementById('back-to-curator')?.addEventListener('click', () => options.onBack?.())
  render()

  async function runGame(): Promise<void> {
    if (status === 'running') return

    resetGame()
    const generation = runGeneration
    const result = simulateFormula(stage, {
      xNext: xFormulaInput.value,
      yNext: yFormulaInput.value,
    })

    if (result.steps === 0) {
      status = 'failed'
      statusMessage = result.reason
      render()
      return
    }

    status = 'running'
    statusMessage = '軌道を計算しています…'
    render()

    for (let index = 1; index < result.path.length; index += 1) {
      await delay(ANIMATION_DELAY_MS)
      if (generation !== runGeneration) return
      currentPosition = result.path[index]
      currentStep = index
      visited.set(pointKey(currentPosition), currentStep)
      if (isPointInList(currentPosition, stage.required)) {
        visitedRequired.add(pointKey(currentPosition))
      }
      statusMessage = `n = ${currentStep} — first Goal hit を探索中`
      render()
    }

    if (generation !== runGeneration) return
    currentPosition = result.position
    currentStep = result.steps
    status = result.status
    visitedRequired = new Set(result.visitedRequired)

    if (result.status === 'success') {
      const reachedGoal = stage.goals.find((goal) => goal.id === result.reachedGoalId)
      statusMessage = `GOAL ${reachedGoal?.label ?? result.reachedGoalId} reached — ${result.steps} steps.`
    } else {
      statusMessage = result.reason
    }
    render()
  }

  function resetGame(): void {
    runGeneration += 1
    currentPosition = { ...stage.start }
    currentStep = 0
    status = 'ready'
    statusMessage = '式を書き換えて、どの Goal に届くか試してください。'
    visited = new Map([[pointKey(stage.start), 0]])
    visitedRequired = new Set()
    render()
  }

  function render(): void {
    renderBoard()
    statusBadge.className = `status-badge ${status}`
    statusBadge.textContent = status.toUpperCase()
    stepValue.innerHTML = `${String(currentStep).padStart(2, '0')} <small>/ ${stage.stepLimit}</small>`
    positionValue.textContent = `(${currentPosition.x}, ${currentPosition.y})`
    checkpointCount.textContent = `${visitedRequired.size} / ${stage.required.length}`
    message.textContent = statusMessage
    message.className = `message ${status}`
    checkpointDots.innerHTML = stage.required
      .map((point, index) => `<span class="checkpoint-dot ${visitedRequired.has(pointKey(point)) ? 'done' : ''}" title="Required ${index + 1}: (${point.x}, ${point.y})">${visitedRequired.has(pointKey(point)) ? '✓' : index + 1}</span>`)
      .join('')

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
    for (let y = 0; y < stage.height; y += 1) {
      for (let x = 0; x < stage.width; x += 1) {
        const point = { x, y }
        const key = pointKey(point)
        const goal = findGoalAtPoint(point, stage.goals)
        const goalIndex = goal ? stage.goals.indexOf(goal) : -1
        const isStart = samePoint(point, stage.start)
        const isBlocked = isPointInList(point, stage.blocked)
        const isRequired = isPointInList(point, stage.required)
        const isRequiredDone = visitedRequired.has(key)
        const isVisited = visited.has(key)
        const isCurrent = samePoint(point, currentPosition) && isInsideStage(currentPosition, stage)
        const classes = [
          'cell',
          isStart && 'cell-start',
          goal && 'cell-goal',
          goal && `goal-${goalIndex % 3}`,
          isBlocked && 'cell-blocked',
          isRequired && 'cell-required',
          isRequiredDone && 'cell-required-done',
          isVisited && 'cell-visited',
          isCurrent && 'cell-current',
        ].filter(Boolean).join(' ')
        const marker = isStart
          ? '<span class="cell-symbol">S</span>'
          : goal
            ? `<span class="cell-symbol">${escapeHtml(goal.label)}</span>`
            : isBlocked
              ? '<span class="blocked-mark"></span>'
              : isRequired
                ? '<span class="required-mark">◆</span>'
                : ''
        const visitStep = visited.get(key)
        const trail = isVisited && !isCurrent
          ? `<span class="trail-step">${String(visitStep).padStart(2, '0')}</span>`
          : ''
        const currentMarker = isCurrent ? '<span class="runner" aria-hidden="true"></span>' : ''

        cells.push(`<div class="${classes}" role="gridcell" aria-label="座標 (${x}, ${y})${cellDescription(point, stage)}" data-x="${x}" data-y="${y}"><span class="coordinate">${x},${y}</span>${marker}${trail}${currentMarker}</div>`)
      }
    }
    board.innerHTML = cells.join('')
  }
}

function mountCurator(initialSeed: string): void {
  let candidate = generateCandidate(initialSeed)
  renderCurator()

  function renderCurator(feedback = ''): void {
    const metadata = candidate.generatorMetadata
    if (!metadata) throw new Error('Generated candidate metadata is missing')
    const approved = loadApprovedCandidates()
    app.innerHTML = `
      <main class="curator-shell">
        <header class="curator-header">
          <div>
            <p class="eyebrow">DEVELOPMENT TOOL / HUMAN APPROVAL REQUIRED</p>
            <h1>Stage <span>Curator.</span></h1>
            <p class="lead">generate → inspect → play → human approve → export</p>
          </div>
          <a class="dev-link" href="./">← GAMEPLAY</a>
        </header>

        <section class="generator-toolbar panel">
          <label>SEED <input id="seed-input" value="${escapeHtml(metadata.seed)}" spellcheck="false" /></label>
          <button id="generate-button" class="button primary" type="button">Generate</button>
          <button id="next-button" class="button secondary" type="button">Next candidate</button>
          <span class="approved-counter">APPROVED <strong>${approved.length}</strong></span>
        </section>

        <section class="curator-grid">
          <article class="candidate-preview panel">
            <div class="panel-heading">
              <div><p class="panel-kicker">CANDIDATE / ${escapeHtml(candidate.id)}</p><h2>Board Preview</h2></div>
              <span class="tier-badge">${candidate.goals.length} GOALS</span>
            </div>
            ${renderCandidateBoard(candidate)}
            <div class="candidate-facts">
              <span>START <strong>(${candidate.start.x}, ${candidate.start.y})</strong></span>
              <span>STEP LIMIT <strong>${candidate.stepLimit}</strong></span>
              <span>REQUIRED <strong>${candidate.required.length}</strong></span>
              <span>BLOCKED <strong>${candidate.blocked.length}</strong></span>
            </div>
          </article>

          <article class="candidate-analysis panel">
            <div class="panel-heading"><div><p class="panel-kicker">BOUNDED SOLVER SAMPLE</p><h2>Goal Analysis</h2></div></div>
            <div class="goal-analysis-list">
              ${candidate.goals.map((goal) => renderGoalAnalysis(goal, candidate)).join('')}
            </div>
            <p class="analysis-note">known solutions は${FORMULA_CATALOG_SIZE}組のbounded template探索結果であり、全解数ではありません。</p>
          </article>
        </section>

        <section class="approval-bar panel">
          <div>
            <p class="panel-kicker">HUMAN APPROVAL BOUNDARY</p>
            <p id="curator-feedback" class="curator-feedback">${escapeHtml(feedback || '実際にPlay/Testし、面白さを人間が判断してください。')}</p>
          </div>
          <div class="approval-actions">
            <button id="play-button" class="button play" type="button">▶ Play / Test</button>
            <button id="reject-button" class="button reject" type="button">Reject</button>
            <button id="approve-button" class="button approve" type="button">Approve</button>
          </div>
        </section>

        <section class="export-panel panel">
          <div><p class="panel-kicker">APPROVED CANDIDATES / LOCAL ONLY</p><p>承認済みcandidateはlocalStorageに保持され、productionへ自動昇格しません。</p></div>
          <div class="export-actions">
            <button id="copy-button" class="button secondary" type="button" ${approved.length === 0 ? 'disabled' : ''}>Copy JSON</button>
            <button id="export-button" class="button secondary" type="button" ${approved.length === 0 ? 'disabled' : ''}>Export JSON</button>
          </div>
        </section>
      </main>
    `

    getElement<HTMLButtonElement>('generate-button').addEventListener('click', () => {
      const seed = getElement<HTMLInputElement>('seed-input').value
      try {
        candidate = generateCandidate(seed)
        renderCurator('指定seedからcandidateを再生成しました。')
      } catch (error) {
        setCuratorFeedback(toMessage(error), true)
      }
    })
    getElement<HTMLButtonElement>('next-button').addEventListener('click', () => {
      candidate = generateCandidate(nextSeed(metadata.seed))
      renderCurator('次のdeterministic candidateを生成しました。')
    })
    getElement<HTMLButtonElement>('play-button').addEventListener('click', () => {
      mountGameplay(candidate, { curatorCandidate: true, onBack: () => renderCurator('Play/Testから戻りました。') })
    })
    getElement<HTMLButtonElement>('reject-button').addEventListener('click', () => {
      candidate = generateCandidate(nextSeed(metadata.seed))
      renderCurator('candidateをRejectし、次のseedへ進みました。')
    })
    getElement<HTMLButtonElement>('approve-button').addEventListener('click', () => {
      const saved = approveCandidate(candidate)
      renderCurator(saved ? 'candidateをlocalStorageへ承認保存しました。' : 'このcandidateはすでに承認済みです。')
    })
    getElement<HTMLButtonElement>('copy-button').addEventListener('click', () => {
      void copyApprovedJson().then(() => setCuratorFeedback('承認済みJSONをclipboardへコピーしました。'))
        .catch((error: unknown) => setCuratorFeedback(toMessage(error), true))
    })
    getElement<HTMLButtonElement>('export-button').addEventListener('click', exportApprovedJson)
  }
}

function renderCandidateBoard(stage: StageDefinition): string {
  const cells: string[] = []
  for (let y = 0; y < stage.height; y += 1) {
    for (let x = 0; x < stage.width; x += 1) {
      const point = { x, y }
      const goal = findGoalAtPoint(point, stage.goals)
      const goalIndex = goal ? stage.goals.indexOf(goal) : -1
      const classes = [
        'preview-cell',
        samePoint(point, stage.start) && 'start',
        goal && 'goal',
        goal && `goal-${goalIndex % 3}`,
        isPointInList(point, stage.blocked) && 'blocked',
        isPointInList(point, stage.required) && 'required',
      ].filter(Boolean).join(' ')
      const content = samePoint(point, stage.start)
        ? 'S'
        : goal
          ? goal.label
          : isPointInList(point, stage.blocked)
            ? '×'
            : isPointInList(point, stage.required)
              ? '◆'
              : ''
      cells.push(`<div class="${classes}" title="(${x}, ${y})">${escapeHtml(content)}</div>`)
    }
  }
  return `<div class="candidate-board" style="--board-size:${stage.width}">${cells.join('')}</div>`
}

function renderGoalAnalysis(goal: GoalDefinition, stage: StageDefinition): string {
  const analysis = stage.generatorMetadata?.goalAnalysis.find((item) => item.goalId === goal.id)
  if (!analysis) return ''
  return `
    <section class="goal-analysis goal-tone-${stage.goals.indexOf(goal) % 3}">
      <div class="goal-analysis-heading"><strong>GOAL ${escapeHtml(goal.label)}</strong><span class="difficulty ${goal.difficulty}">${goal.difficulty?.toUpperCase()}</span></div>
      <dl>
        <div><dt>known solutions</dt><dd>${analysis.knownSolutionCount}</dd></div>
        <div><dt>min expression tier</dt><dd>${analysis.minKnownExpressionTier}</dd></div>
        <div><dt>min known steps</dt><dd>${analysis.minKnownSteps}</dd></div>
        <div><dt>step slack</dt><dd>${analysis.stepSlack}</dd></div>
      </dl>
      <div class="witness-code"><code>x′ = ${escapeHtml(analysis.representativeWitness.xNext)}</code><code>y′ = ${escapeHtml(analysis.representativeWitness.yNext)}</code></div>
    </section>
  `
}

function getDefaultFormulas(stage: StageDefinition): FormulaPair {
  const witness = stage.generatorMetadata?.goalAnalysis[0]?.representativeWitness
  return witness ?? { xNext: 'x + 1', yNext: 'y' }
}

function approveCandidate(candidate: StageDefinition): boolean {
  const approved = loadApprovedCandidates()
  if (approved.some((stage) => stage.id === candidate.id)) return false
  localStorage.setItem(APPROVED_STORAGE_KEY, JSON.stringify([...approved, candidate]))
  return true
}

function loadApprovedCandidates(): StageDefinition[] {
  try {
    const value = localStorage.getItem(APPROVED_STORAGE_KEY)
    return value ? (JSON.parse(value) as StageDefinition[]) : []
  } catch {
    return []
  }
}

async function copyApprovedJson(): Promise<void> {
  await navigator.clipboard.writeText(JSON.stringify(loadApprovedCandidates(), null, 2))
}

function exportApprovedJson(): void {
  const json = JSON.stringify(loadApprovedCandidates(), null, 2)
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'approved-stages.json'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
  setCuratorFeedback('approved-stages.jsonをExportしました。')
}

function setCuratorFeedback(text: string, error = false): void {
  const feedback = document.getElementById('curator-feedback')
  if (!feedback) return
  feedback.textContent = text
  feedback.classList.toggle('error', error)
}

function cellDescription(point: Point, stage: StageDefinition): string {
  if (samePoint(point, stage.start)) return ' Start'
  const goal = findGoalAtPoint(point, stage.goals)
  if (goal) return ` Goal ${goal.label}`
  if (isPointInList(point, stage.blocked)) return ' 通行禁止'
  if (isPointInList(point, stage.required)) return ' 必須通過'
  return ''
}

function isInsideStage(point: Point, stage: StageDefinition): boolean {
  return point.x >= 0 && point.x < stage.width && point.y >= 0 && point.y < stage.height
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`#${id} was not found`)
  return element as T
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}
