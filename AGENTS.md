# AGENTS.md

## Game philosophy

- Recurrence relation itself is the program. 盤面固有処理ではなく、単一の離散時間系を設計して解く。
- `if`、三項、比較、boolean、switch相当などの条件分岐を式へ導入しない。
- Multiple valid solutions are expected. generator式は唯一解ではなく到達可能性を示すwitness。
- First Goal hit determines the result. 複数Goalを順番に踏むゲームではない。
- 将来はreached Goalに応じて次stageが分岐しうるが、現在stage graphは未実装。

## Content workflow

`generate → inspect → human approve → integrate`

自動生成candidateを無検証でproductionへ入れない。curatorで実際にPlay/Testし、人間が面白さを承認したJSONだけを静的stage definitionへ手作業で統合する。

## 技術構成

Vite + TypeScript + Vanilla HTML/CSS/TypeScript。盤面はCSS Grid。UI framework、Canvas、backend、ゲームエンジンは使わない。依存はViteとTypeScriptのみ。

## 主要ファイル

- `src/stage.ts`: production / generator共通schema。generator metadataはruntimeでoptional。
- `src/simulation.ts`: gameplayとsolverが共有するfirst-goal-hit simulation。
- `src/stages.ts`: 承認済みproduction stageの静的定義。
- `src/generator.ts`: seeded candidate生成、小さな式template catalog、bounded solution sampling、難度metadata。
- `src/main.ts`: 4×4 multi-goal gameplayと`?mode=generator` curator。
- `src/expression.ts`: `x y n`、整数、`+ - * % ()`だけを扱う安全なparser。
- `scripts/validate-generator.ts`: generator invariantsのdeterministic validation。
- `docs/stage-generation.md`: 生成・難度・承認workflowの詳細。

## 守るべき設計方針

- アイデア検証と人間の選定速度を優先し、不要な抽象化・依存・serviceを増やさない。
- Goal難度はwitnessではなく、探索済み既知解の最小tierで評価する。
- solution countを「全解数」と呼ばず、必ずknown solutionsとして扱う。
- requiredはstage-wide。複数witnessの共通通過セル以外へ無理に置かない。
- `observedCycleLength`はbounded位置列の観測値で、数学的周期と断定しない。
- Run多重実行とReset後の古い非同期更新を防ぐ。
- 変更後は `npm run typecheck`、`npm run build`、`npm run validate:generator` を通す。

## 現在未実装

条件分岐式、production複数stage、stage graph / 遷移、スコア、完全全解探索、AI生成、backend、database、account、cloud保存、自動production昇格、厳密な周期解析、ストーリー、モバイル最適化。
