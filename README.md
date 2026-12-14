# Open Island 0.7 · 長期運転

[公開版](https://mosuzuki.github.io/artificial-society/) で **Epidemic Simulation** を選ぶ。最上部で期間（既定100日、1〜365日または Unlimited）とモードを設定し **Start Simulation** を押す。新しい島を生成するので、途中から続ける場合は **Resume** を使う。

- **Visual** は3Dを毎フレーム、**Fast** は運転中に約250ミリ秒間隔で描画する。最速は **Headless / MAX**。3Dを止めてグラフと実測速度を更新する。倍率は目標値。
- 期間のボタンは日数。100日から180日に延ばす場合は **180 → Extend current run**。追加日数でなく開始時からの合計。完了後は延長してから Resume。Unlimited からの終了は Stop。Stop は結果を残して運転終了、Reset は実験条件と世界の初期化。
- **Chart window** で表示日数を、**End day** で表示終点を指定する。空欄なら最新。全期間は Full run と空欄。反復と比較では有限日数を選ぶ。
- [計算規則](SIMULATION_PROTOCOL.md)・[計測条件](PERFORMANCE.md)・[検証範囲](VALIDATION.md) を参照。ブラウザを閉じる前に必要な世界を保存する。

---

# Artificial Society Laboratory 0.7

[公開アプリ](https://mosuzuki.github.io/artificial-society/) の **Epidemic Simulation** を開き、Nominal R₀ と日数などを設定し **Start Simulation** を押す。同じ画面の上部に現在の9指標、下に5グラフが表示される。開始すると設定欄は閉じる。再度開くと次回の条件を編集できる。進行中の介入変更だけは Apply policies now で反映できる。Reset は既定条件の未導入世界に戻して一時停止する。

グラフの横軸は開始後の日数。初日は06時開始で日別集計は0時区切り。入院の内訳は Hospitalizations の下、従来の追加導入・研究データ・反復は Secondary Analytics にある。World の地図下で入離島の実績を確認できる。以下の旧版の Settings と Health はこの画面に統合した。

[疾病設定](DISEASE_MODEL.md) · [病院](HEALTH_SYSTEM.md) · [航空便](AIR_TRANSPORT.md) · [試験](VALIDATION.md)

---

# Artificial Society Laboratory · 0.6.0

[島を開く](https://mosuzuki.github.io/artificial-society/) · [航空交通](AIR_TRANSPORT.md) · [開放人口](POPULATION_DYNAMICS.md) · [介入](INTERVENTION_MODEL.md) · [検証](VALIDATION.md)

## 空港のある島で実験する

1. World の **View airport** で進入、降機、搭乗、離陸を追う。起動時は住民1,000人、3便/日、12席で疾病は未導入。
2. **Settings** で規模、便、期間、乱数、仮想疾病の型と島外シナリオを選ぶ。Advanced で詳細値を確認する。初期曝露0人、島外 None なら疾病イベントのない対照が作れる。
3. 水際対策、任意の外出制限、接種を選び **Start new run** を押す。既存世界は置き換わる。途中で介入だけを変更するには **Apply policies now** を使う。
4. **Health** で日別発生と現在数、入離島、免疫、接種の推移を見る。設定した時間で一時停止する。**Data** は社会活動と実験条件を含むデータ出力、**Compare** は同一の初期世界からの[5条件比較](EXPERIMENT_FRAMEWORK.md)に使う。
5. 途中の世界は **Lab** で保存・復元できる。従来の閉鎖世界を使う場合は Lab の Reset または World の Create island を選ぶ。

仮想時間を用いる教育・研究用のモデルです。実在の疾病、製剤や政策効果の予測には使えません。

## 既存の島と研究機能

[島を開く](https://mosuzuki.github.io/artificial-society/) · [検証結果](VALIDATION.md) · [性能](PERFORMANCE.md) · [変更履歴](CHANGELOG.md)

海に囲まれた架空の島に1,000人が暮らす計算実験環境です。3つの居住地区と中心市街地に空港・宿泊施設を除いて計100施設があり、住民は徒歩やバスで移動します。実際に生じた個体間の近接、同室、交流、身体接触を区別して記録します。現実の人口への較正は行っていません。

## 仮想疾病を導入する

1. 右の **Health** を開く。通常の島には疾病がありません。Disease & reporting assumptions で仮想時計、免疫減衰、病床、報告などを設定できます。
2. New exposures に人数を入れ、**Introduce now** を押します。選ばれた住民は黄色の E から始まります。青は S、赤は I、緑は R です。死亡者は記録に残り、地図から消えます。Disease colors で色分けを切り替えられます。
3. **Run headless** で早送りできます。Pause で停止し、Return to 3D で同じ時点の島を表示します。Agent で研究者用の履歴と本人の認識を確認できます。
4. Health 下部の Research tables から CSV / JSON を取得します。epidemic にはモデル内の真値、surveillance には医療・報告の観測値が入ります。
5. 同じ初期世界で反復するには導入前に Pause を押し、Health の Repeated experiments で試行数と時間を指定して Run in worker を押します。導入済みなら現在の経過を引き継ぎます。元の世界は変更しません。保存・復元は Lab を使います。

短縮した仮想時間と教育用の仮定を使います。実在の疾患に対する予測や医療上の判断には使えません。

[疾病モデル](DISEASE_MODEL.md) · [医療システム](HEALTH_SYSTEM.md) · [サーベイランス](SURVEILLANCE_MODEL.md) · [1,000人の72時間反復結果](docs/results/health-repeats.json)

## 操作

- **World** で地区名を押すと拡大します。ドラッグで回転、Shift＋ドラッグで平行移動、ホイールで拡大縮小できます。Interiors で外壁・屋根を隠します。画面下部の Site pairs は同一施設に滞在中の全ペア数です。
- **Mobility** では選んだ住民の経路、車両別乗車人数、停留所の列、道路負荷、地区間の移動を確認できます。Agent で個体番号を指定し、Follow で追跡できます。
- **Contacts** で近接と空間共有を切り替え、場所や個体を絞ります。**Analytics** で時間窓とイベント区分を選び、Calculate at current tick を押すと、その時点の行列とネットワーク指標が得られます。下の Research tables から個別の events をCSVまたはJSONで取得できます。同じ時点で複数表を取得するには Pause を押してください。
- **Agent / Cognition / Network** では判断記録、記憶、学習、信頼関係を確認できます。Network は社会関係を、Analytics は観測された接触を扱います。
- **Lab** は世界を保存・復元し、条件を変えた分岐を比較します。**AI** の Local test は非同期提案の動作確認用です。外部サービスへの接続は既定で無効です。

## バスの本数を変える比較実験

1. World 下部の Create island で初期状態を作り、Lab の Save checkpoint を押します。保存前に現在の世界を残す場合は先に保存してください。
2. Lab の Shop supply にある既定値0を消し、Buses per line に1、Ticks に720を入力します。Compare で既定の各2台と各1台を6時間ずつ並列計算します。
3. 結果の windowPartners は期間中の平均近接相手数、windowNearMinutesPerPerson は1人あたりの近接分数です。Results JSON に両群の値と条件が入ります。Fork で介入側を開き、必要な時間まで進めて個別イベントも調べられます。

## 再現

ルートで `python -m http.server 8000` を実行し http://localhost:8000/ を開きます。3Dには WebGL 2 とCDN上のThree.js 0.170.0を使います。ヘッドレス計算と単体試験は外部通信不要です。Node.js 22以上で `npm test`、`node scripts/contact-benchmark.js`、`node scripts/island-experiments.js` を実行できます。

```js
import {Simulation} from './src/model/engine.js';
import {snapshot} from './src/statistics.js';
import {fork} from './src/experiment.js';
import {matrix} from './src/analysis.js';
import {research,tableCSV} from './src/data.js';
const cp=snapshot(new Simulation({seed:42,population:1000,island:{districts:3}}));
const w=fork(cp,'fewer',{vehicles:1}).run(720);
console.log(matrix(w,'age',{type:'near'}));
const csv=tableCSV(research(w,'events'));
```

## 技術文書

[地形・交通](ISLAND_MOBILITY.md) · [接触計測・行列](CONTACT_MODEL.md) · [構成](ARCHITECTURE.md) · [進行](SIMULATION_PROTOCOL.md) · [認知](COGNITIVE_MODEL.md) · [記憶](MEMORY_SYSTEM.md) · [学習](LEARNING_MODEL.md) · [社会関係](SOCIAL_MODEL.md) · [比較実験](EXPERIMENT_FRAMEWORK.md) · [データ](DATA_SCHEMA.md) · [AI接続](AI_INTEGRATION.md) · [今後の課題](ROADMAP.md)
