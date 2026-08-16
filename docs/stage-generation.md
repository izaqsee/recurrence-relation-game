# Stage generation design

## 目的

人間が4×4盤面をゼロから作る負荷を減らしつつ、「面白いか」の最終判断を人間に残す。generatorはproduction content publisherではなく、candidate pickerのための開発ツールである。

## Candidate生成

1. seed文字列を32bit値へhashし、deterministic PRNGを作る。
2. 4×4内からStartを選ぶ。
3. Easy / Normal / Hardの小さなtemplate catalogをStartから最大8step simulationする。
4. 盤外へ即時退出、2step未満、訪問位置3個未満、終点が既出、catalog内に1step到達解がある終点を除外する。
5. 異なる終点・軌道形状を持ち、可能ならtierも異なる2〜3軌道を選ぶ。
6. 各witnessが他のGoalへ先に触れない組合せだけを採用する。
7. requiredは全witnessの共通通過セルからのみ選ぶ。適切な共通セルがなければ0個。
8. blockedはStart / Goal / required / witness path以外から少量配置する。
9. 完成盤でwitnessを再simulationし、first-goal-hit、required、blockedの整合を検証する。

完全なrandom AST生成は行わない。巨大・不安定な式を避け、4×4で観察可能な小定数 `-2..2`、modulus `2..4` を中心にする。条件分岐templateは存在しない。

## Solver samplingと難度

完成candidateに対して同じbounded formula catalogを再探索する。Goalごとに以下を保存する。

- `knownSolutionCount`
- `minKnownExpressionTier`
- `minKnownSteps`
- `representativeWitness`
- `stepSlack`

式tier:

- Easy: 自己座標と小定数、`+ -`
- Normal: `n`を直接使う
- Hard: `%`または`x / y`相互参照

Goal表示難度は最小既知tierを基準に、required数と小さいstepSlackを盤面難化要因として加味する。探索空間外の解がありうるため、known solutionsを唯一解・全解数とは解釈しない。

同じ座標の再訪から `observedCycleLength` を記録する場合があるが、`n`依存系では同じ座標でも次状態が一致するとは限らない。これはbounded simulation上の観測値にすぎない。

## Schemaと承認

`StageDefinition`をgameplayとgeneratorで共有する。`generatorMetadata`はoptionalなのでproduction runtimeは生成履歴を必須としない。Goalは`id`、`label`、`position`に加え、optionalな`difficulty`と`nextStageId`を持つ。

CuratorのApproveはlocalStorageへ保存するだけで、source codeを書き換えない。Copy / ExportしたJSONをreviewし、採用するものだけを`src/stages.ts`などの静的定義へ手作業で統合する。

## Validation

`npm run validate:generator` は複数seedについて次を確認する。

- 同じseedのJSON一致
- catalogに条件分岐構文がない
- candidateにGoalが2個以上ある
- Goalごとにknown solutionとwitnessがある
- witnessのfirst Goal hitが期待Goalである
- witnessがblockedで失敗しない
- witnessが全requiredを通過する
