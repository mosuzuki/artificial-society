# 研究データ 0.3.0

Snapshot JSON が復元用の完全形式。共有地図を places として一度保存し、residents の home, work, goal は施設 ID、route は残り経路 [x,z] 列。復元時に同じ地図オブジェクトへ結び直す。内部個体 ID は0始まり、画面の Resident は1始まり。minute は初日0時からの分、tick は初日06:00からのステップ数。対象は自分で生成した同じ版の保存物。形式・地図・座標等は検査するが、任意の外部データに対する完全な検証器ではない。

- modelVersion, seed, rng, checkpoint, meta は版、初期または分岐シード、現在の乱数状態、保存点、実験ID・親・変更履歴。config と environment が条件、socialCounts と interactions が累計と交流、frames が時系列。ai は設定した場合のみ。
- residents は身体、記憶、人格、主観状態、意思決定と計画、未評価行動 pending、学習係数・推定値・累計・履歴。traces に知覚、候補別得点と実際の判断が入る。memory.social のキーは相手。履歴は過去の記録時点を示す。
- Research CSV は model,experiment,seed,tick,minute,type,agent,json の長形式。state, decision, outcome, belief, episode, memory, tie, contact, frame, position, ai, experiment を種別ごとのJSON列で保存する。過去のイベントは現在の世界に継承した履歴を含み、分岐時刻との照合が必要。records ジェネレータを別の保存先へ接続できる。CSVは解析用で復元にはJSONを使う。
- 比較結果は対ごとに control, intervention, delta。agents の列はID、活動、目的地、資源、健康、接触累計、関係数。frames.trajectories はID、x、z、活動、目的地、健康、資源、移動中フラグ。分布のばらつきは母標準偏差、有向リンクには初期関係も含む。
- Observed JSON は標本の活動・丸めた健康と位置のみ。AI応答ログは入力、承認された出力と使用時刻を含む。通信機能そのものは保存しない。

既定で120 tick ごとに24フレームを保持。aggregate で軌跡を省ける。判断3件、行動結果24件、交流1,500件を config.traces, history, events で変更可能。信念更新12件とAIログ256件は固定。gzip圧縮はLabで選ぶ。長期全件保存には外部ストリームが必要。検証は復元・CSV試験とブラウザ操作記録を参照。
