# Artificial Society Laboratory · 0.3.0

架空の街で1,000人が暮らす計算実験環境です。個体が何を知り、何を選んだかを追跡し、同じ世界から条件を変えて比較できます。人工生命、計算社会科学、人口健康や因果推論の研究に向けた基盤です。実在の人間・都市への較正や妥当性検証は行っていません。

[公開アプリ](https://mosuzuki.github.io/artificial-society/) · [実験結果](VALIDATION.md) · [計測](PERFORMANCE.md) · [変更点](CHANGELOG.md)

## 最初の実験

1. **Agent** で住民番号を入力するか3Dの住民をクリックします。Follow で追跡し、ドラッグで視点移動、スクロールで拡大します。Pause で止め、Decision traces を開くと各候補の実際の得点と参照記憶を確認できます。
2. **Cognition** で選択履歴と累積報酬を、**Network** で関係と情報伝達を調べます。曲線には行動の完了が2回必要です。Headless は描画を停止して計算を速めます。
3. **Lab** で Save checkpoint を押してから Compare を実行します。既定では同じ時点の対照と全店の供給を止めた世界を120モデル分進めます。Results JSON で各世界の結果を保存できます。Fork は条件を変えた世界を開きます。現在の世界を残すには先に保存してください。
4. **AI** で hybrid と Local test を選択して Apply を押すと、先頭5人にテスト用の提案が届きます。次の判断まで進め、Applied と各人の判断記録を確認します。外部モデルへの接続は既定で無効です。

## 実行・再現

ルートで `python -m http.server 8000` を実行し http://localhost:8000/ を開きます。GitHub Pages は main のルートを静的配信します。3DにはWebGL 2と外部CDNの Three.js 0.170.0 が必要です。Node.js 22以降の `npm test` は追加パッケージやネットワークを使いません。

```js
import { Simulation } from "./src/model/engine.js";
import { snapshot, restore } from "./src/statistics.js";
import { fork, result, difference } from "./src/experiment.js";
const original = new Simulation({seed:42, population:1000}).run(720);
const cp = snapshot(original);
const a = restore(cp).run(240);
const b = fork(cp, "limited", {supply:0.25}).run(240);
console.log(difference(result(a), result(b)));
```

## 技術文書

- [構成](ARCHITECTURE.md) · [進行規則](SIMULATION_PROTOCOL.md) · [旧版の仕様](docs/model.md)
- [認知](COGNITIVE_MODEL.md) · [記憶](MEMORY_SYSTEM.md) · [学習](LEARNING_MODEL.md) · [交流](SOCIAL_MODEL.md)
- [比較実験](EXPERIMENT_FRAMEWORK.md) · [データ](DATA_SCHEMA.md) · [AI接続・観測・研究API](AI_INTEGRATION.md) · [今後の課題](ROADMAP.md)
