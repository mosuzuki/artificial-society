# 0.7 追加項目

experiment と健康表の meta.target は r0、severeShare、ifr。後二者は0〜1。手動の旧方式では null。air.config.stayDays は目標日数。days の admissions と discharges は日別件数、inpatients は時点在院者、inpatientDeaths は日別入院中死亡。入院累積は再入院を含む延べ件数。care に transfer と inpatientDeaths が加わる。入院患者の活動表示は hospital。

---

# 開放人口と介入 0.6

Data から CSV または JSON を取得する。meta はモデル版、実験ID、シード、tick、minute、初期住民数、終了予定tick、航空条件、現在の介入と疾病条件。時刻は初日0時からのモデル分。CSV は meta_ 列を各行に付加し、配列やオブジェクトをJSONセルとする。Health の個票に島内滞在、旅行区分、接種フラグ、感染エピソードの origin を追加した。

| 表 | 内容と単位 |
|---|---|
| flights | 便ごとに機体ID、予定時刻、定員、予定入島数、拒否ID、到着・予約・出発名簿、現在段階。actual は降機開始時に確定 |
| arrivals / departures / movements | 入島、離島、または両方。個体ID、時刻、便ID、身分、感染状態、島外由来判定または実滞在分と帰島予定 |
| population / social | 同じ日別結合表。現在人口と登録、訪問、島外、死亡、接種、人口残差、航空流量、実利用者、移動、就労、交流、近接指標。末日は途中値 |
| policies / execution | 最新の3条件と時刻付きの条件変更・開始・停止。start の affected はその期間の実績累計 |
| vaccinations | 接種時点、ID、感染予防効果の百分率、未設定の重症化予防効果 |
| epidemic | 日別発生、状態、入院、死亡、報告、免疫、接種。newInfections は initialCases（手動追加含む）＋ external ＋ local |
| experiment | 実験条件、親、実行ログ、導入ID、終了時点集計、日別疾病・社会活動 |
| Compare の結果 | 1反復1群1行。seed、checkpoint、初期乱数・症例ID、介入、観察終点と集計。JSON の distribution に群別の最小・中央値・最大 |

Lab の復元形式では air に航空機の現在座標・名簿・次便、全移動、乱数状態、介入、集計用集合を持つ。residents は過去の訪問者を含み、travel、away、vaccine を持つ。島内の人数は present を用いる。旧形式の閉鎖世界を読み込んでも空港は自動追加しない。

## 共通の健康データ（0.5以降）

Health → Research tables または src/health-research.js の healthTable(world, table) を使う。JSON は meta、table、rows。CSV はメタデータを meta_ 列、配列をJSONセルにする。モデル版、実験ID、世界シード、疾病シード、tick、初日0時からのモデル分、仮想疾病設定が付く。IDは内部で0始まり、画面の Resident は1始まり。まだ発生していない時点は null またはフィールドなし。

| 表 | 1行の意味 |
|---|---|
| states | 個体の身体、感染、臨床、生死、検査、入院、免疫、死亡時点。死亡者は最後の状態を凍結する |
| infections | 個体・エピソード別の感染、感染性開始、発症、受診、検査、診断、入退院、回復、死亡時点。source が null の行は導入例 |
| clinical / recovery / deaths | 臨床遷移、回復、死亡イベント。id と episode で感染履歴へ結合する |
| immunity | 個人の免疫水準、最終回復、経過分、獲得・消失履歴、接種歴の予約欄 |
| care | 受診・検査・結果・診断・入退院など。facility は診療所ID |
| population / hourly | 日別の人口と保有状態 / 導入時と毎正時の状態 |
| epidemic | 日別イベント数とその時点の状態。newInfections、onsets、deaths、recovered は日別、ever、infections、dead、recoveries は累積 |
| surveillance / notifications | 日別の受診、検査、入退院、報告等 / 報告済みの個別記録。origin が元の診断・死亡時刻、minute が報告時刻 |
| experiment | 初期条件、分岐、導入履歴、集計、疾病・報告乱数状態 |

反復は別の Runs CSV と Full JSON。各試行の開始シードと共通の保存点、計算期間、日別値、終了判定を記録する。CSVは試行単位、JSONには分位点も含める。完全な再開には Lab の保存点が必要。既存の接触・移動履歴の上限と独立に、疾病エピソードと日別・時間別の健康記録を保持する。長期試験は保存容量に注意する。

---

# 島のデータ 0.4.0

Lab の完全JSONが再開用。island は縮尺、設定 c、ゾーン、道路、世帯と施設、transit は車両・待ちに関係する運行状態、contacts は接触計測の状態。各個体の trip、mode、room、transport、trail に進行中の移動と学習がある。閉じたイベントは内部では配列に圧縮する。研究では Analytics の表または src/data.js の research(world, table, options) で名前付き列に展開する。

| 表 | 測定対象 |
|---|---|
| events | id、a、b、type、start、end、duration、min、mean、location、space、kind、context、indoor、vehicle、activity、modes、interaction、physical、bands、gaps、ongoing |
| trips / od | 完了・失敗した移動の出発到着、手段、車両、待ち・乗車時間、距離、成否 / 成功した地区間移動の累計 |
| rides / occupancy / trajectories | 停留所到着時の車両と乗客ID / 施設別在館数と上限 / 時刻ごとの位置・目的地・移動状態 |
| network / centrality | 窓別のペアと重み、方向別信頼 / 個体別次数、重み付き次数、連結成分、集団、媒介中心性 |
| matrix / daily / population | 行列の総数・時間・率 / 日別の個人集計 / 集団分布と全近接の日週別推移 |
| metadata | 版、乱数、初期人口、地理・交通条件、親と変更履歴 |

JSON は meta、table、rows。CSV はメタ情報を meta_ 列、配列・オブジェクトをJSONセルにする。個体・施設・車両IDは0始まり。時刻は初日0時からの分、距離はm。events は全種類を含み、時空間の選択に重なるイベントを切り詰めずに返す。進行中の行も含む。type による絞り込みは分析表に適用する。身体接触は physical 列で識別する。network と matrix は窓の境界で継続分数を切る。移動関連の表は保持履歴全体を使う。Lab のResearch CSVは従来の認知・社会行動用で、個別の接触はAnalyticsから取得する。

終了イベントの既定上限は20万件で、超えると古い終了記録を10%ずつ破棄する。active は別に維持する。dropped と retainedAfter を必ず確認する。移動と車両到着は各16,000件、個人の移動履歴は96件、軌跡表示は直近100経路点。観測フレームの既定は120 tickごとに24件。集約モードは軌跡を省く。日週別の全近接開始数と分数は終了イベントの破棄後も残る。無期限に全記録を保存する場合は定期的に取得し、実験とイベントIDで突合する。

---

以下は0.3の仕様・検証記録。変更点は上の0.4の記述を優先する。

# 研究データ 0.3.0

Snapshot JSON が復元用の完全形式。共有地図を places として一度保存し、residents の home, work, goal は施設 ID、route は残り経路 [x,z] 列。復元時に同じ地図オブジェクトへ結び直す。内部個体 ID は0始まり、画面の Resident は1始まり。minute は初日0時からの分、tick は初日06:00からのステップ数。対象は自分で生成した同じ版の保存物。形式・地図・座標等は検査するが、任意の外部データに対する完全な検証器ではない。

- modelVersion, seed, rng, checkpoint, meta は版、初期または分岐シード、現在の乱数状態、保存点、実験ID・親・変更履歴。config と environment が条件、socialCounts と interactions が累計と交流、frames が時系列。ai は設定した場合のみ。
- residents は身体、記憶、人格、主観状態、意思決定と計画、未評価行動 pending、学習係数・推定値・累計・履歴。traces に知覚、候補別得点と実際の判断が入る。memory.social のキーは相手。履歴は過去の記録時点を示す。
- Research CSV は model,experiment,seed,tick,minute,type,agent,json の長形式。state, decision, outcome, belief, episode, memory, tie, contact, frame, position, ai, experiment を種別ごとのJSON列で保存する。過去のイベントは現在の世界に継承した履歴を含み、分岐時刻との照合が必要。records ジェネレータを別の保存先へ接続できる。CSVは解析用で復元にはJSONを使う。
- 比較結果は対ごとに control, intervention, delta。agents の列はID、活動、目的地、資源、健康、接触累計、関係数。frames.trajectories はID、x、z、活動、目的地、健康、資源、移動中フラグ。分布のばらつきは母標準偏差、有向リンクには初期関係も含む。
- Observed JSON は標本の活動・丸めた健康と位置のみ。AI応答ログは入力、承認された出力と使用時刻を含む。通信機能そのものは保存しない。

既定で120 tick ごとに24フレームを保持。aggregate で軌跡を省ける。判断3件、行動結果24件、交流1,500件を config.traces, history, events で変更可能。信念更新12件とAIログ256件は固定。gzip圧縮はLabで選ぶ。長期全件保存には外部ストリームが必要。検証は復元・CSV試験とブラウザ操作記録を参照。
