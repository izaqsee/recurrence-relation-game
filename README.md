# Recurrence Runner

分岐命令を使わず、2本の漸化式が生成する整数座標の軌道だけでGoalを目指すパズルゲームです。現在は「式を書く → Run → 軌道と失敗理由を見る → 書き換える」という試行ループと、人間が良問候補を高速に選ぶ制作workflowを検証しています。

## 起動方法

Node.js 20.19以降（または22.12以降）を用意します。

```bash
npm install
npm run dev
```

- Gameplay: `http://localhost:5173/`
- Stage Curator: `http://localhost:5173/?mode=generator`

品質確認:

```bash
npm run typecheck
npm run build
npm run validate:generator
```

## 現在のゲーム仕様

- 標準盤面は4×4
- 1ステージに複数のGoal（A / B / C）を配置可能
- 最初に触れたGoalで実行終了し、到達Goalを結果として表示
- required cellsをすべて通過している場合のみGoal到達成功
- blocked cell、盤外、step上限、式エラーは失敗
- stepごとの軌道アニメーション、現在座標、required進捗、失敗理由を表示
- 複数の有効な解法と、Goalごとの異なる解法を許容

式で利用できるのは `x`、`y`、`n`、整数、`+`、`-`、`*`、`%`、`()` です。[src/expression.ts](src/expression.ts) の小さなパーサで許可構文だけを解析し、`eval` / `new Function` は使いません。`if`、三項演算子、比較、booleanなどの条件分岐はゲームの方針として導入しません。

## 操作方法

1. `x[n+1]` と `y[n+1]` を入力する
2. **Run Orbit** を押す
3. 最初にどのGoalへ入ったか、または失敗理由を確認する
4. **Reset** して式を調整する（入力式は残ります）

production stageの初期式 `x + 1` / `y` はGoal Aへの動作サンプルです。Goal Bには別の漸化式で到達できます。

## 難度の考え方

難度は次の2軸を分けて保持します。

- 式: Easy（自己座標と小定数）/ Normal（`n`）/ Hard（`%`、`x`と`y`の相互参照、複雑な周期候補）
- 盤面: `requiredCount` と `stepSlack = stepLimit - minKnownSteps`

Goalの式難度はgeneratorのwitnessではなく、bounded探索で見つかった既知解のうち最も簡単なtierを基準にします。表示される解数は全解数ではなく **known solutions** です。

## Development Stage Generator

`?mode=generator` では、小さな式template集合からdeterministic candidateを生成できます。

1. seedを指定して **Generate**（同じseedは同じcandidate）
2. 4×4盤面、複数Goal、known solutions、最小tier、最小step、witnessを確認
3. **Play / Test** で通常gameplayと同じUIから手触りを確認
4. **Approve** または **Reject**
5. 承認済みcandidateを **Copy JSON** / **Export JSON**

承認結果はlocalStorageだけに保持され、production stageへ自動追加されません。必ず `generate → inspect → human approve → integrate` の境界を維持してください。詳細は [docs/stage-generation.md](docs/stage-generation.md) を参照してください。

## 主なファイル

```text
src/
├─ main.ts             # gameplay / curator UI
├─ stage.ts            # productionとgenerator共通のstage schema
├─ stages.ts           # 静的なproduction stage
├─ simulation.ts       # first-goal-hit semanticsの共通simulation
├─ generator.ts        # seeded生成、式catalog、known solution探索
├─ expression.ts       # 許可構文限定の式パーサ
└─ style.css           # CSS Grid盤面とUI
scripts/
└─ validate-generator.ts
```

## 今回含めないもの

条件分岐式、AI / LLM問題生成、backend、database、account、cloud保存、自動production昇格、完全全解探索、厳密な力学系解析、stage graph UI、ストーリー、ゲームエンジンは含めていません。
