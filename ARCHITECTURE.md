# 構成と境界

| 層 | 主なファイル | 入出力 |
|---|---|---|
| Physical | src/model/space.js, engine.js, random.js | 固定地図と世界別の供給・時計・乱数から移動を更新 |
| Biological | src/model/agents.js, health.js | 身体、移動、現地の供給から生理状態を更新 |
| Cognitive | src/model/cognition.js, memory.js, decision.js, learning.js | 局所知覚から候補、方策、経路要求、経験と報酬を生成 |
| Social | src/model/social.js | 滞在索引から対を抽出し、方向別関係・交流を更新 |
| Observation | src/observation.js, statistics.js, data.js | 標本・集計・全状態の異なる読み出し |
| Experiment | src/experiment.js, worker.js, lab.js | 復元、介入、反復、比較と永続化 |
| AI | src/ai.js, scientist.js, control.js | 提案と検証、観測・研究の操作窓口 |

Simulation は画面、DOM、Three.js に依存しない。src/app.js が進行と表示を結び、visualization.js は表示・選択だけを担当する。通常表示は同じスレッドで計算し、比較実験は別々の Worker で走らせる。画面停止中もカメラを操作できる。ヘッドレスでは描画を省く。描画初期化に失敗した場合も計算とデータ出力を利用できる。

世界間で共有するのは地図などの定数である。方策は候補行と主観状態を入力し、候補の1つを返す。外部接続は別途明示的に設定する。テスト5・6で世界間の独立性を確認する。今後は大規模人口で進行用Workerの導入効果を比較する。
