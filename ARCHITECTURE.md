# 人口健康層 0.5

src/model/engine.js が任意の疾病モジュールを呼ぶ。contact.js は一度の距離計算から近接区間をコールバックで通知し、disease.js が個体ごとの経過を更新する。care.js が診療所、記憶、本人向けの症状入力をつなぐ。surveillance.js が報告待ち、日別の発生数と保有数を管理する。可視化は health-ui.js と visualization.js、研究用の表と反復は health-research.js と health-worker.js に分離した。旧版の接触処理自体は疾病に関する乱数を消費しない。疾病を有効にした後は、接触の計測条件が疾病経過と将来の行動にも影響する。

---

# Island World 0.4 の構成

- src/model/island.js が各世界の海岸、地形、道路グラフ、建物、世帯、ノード間の経路を生成する。旧地図は比較実験専用。
- cognition.js と decision.js で主観状態と行動候補を作り、mobility.js で交通費、負担、時刻、過去の経験を評価する。最終的な経路と入場の権限はエンジンが持つ。
- social.js が同室で社会的な交流を生成する。contact.js は移動後の位置と交流を別々に観測する。観測による乱数消費はない。
- analysis.js は時間窓を切り出し、analytic-worker.js は接触ネットワークを計算する。実験は worker.js、入出力は data.js、画面は island-ui.js と visualization.js に分離した。
- 旧版の外部AI接続はそのまま利用可能。徒歩・バスを含む候補の見積もりを渡し、AIは移動や接触記録を直接書き換えられない。

スナップショットごとに地図・運行・接触状態も独立する。経路のキャッシュは地図別のWeakMapで保存対象外。島外の入出境や任意の地図の読込みは将来の拡張。

---

以下は0.3の仕様・検証記録。変更点は上の0.4の記述を優先する。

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
