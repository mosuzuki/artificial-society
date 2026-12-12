# Artificial Society Laboratory

独立した仮想の街で、1,000人の住民が身体状態、時刻、個人の選好に応じて行き先を決める計算実験基盤です。人口健康、公衆衛生、社会科学に共通する個体ベースの研究環境を目指しています。

[公開アプリ](https://mosuzuki.github.io/artificial-society/) · [モデル仕様・アーキテクチャ・ロードマップ](docs/model.md)

## 操作と再現

ドラッグで視点を回転し、スクロールで拡大縮小、住民をクリックすると個体情報が表示されます。Pause / Resume と速度を変更できます。Seed に 0〜4294967295 の整数を入力して Reset を押すと、そのシードの初日06:00から開始します。既定値は42です。Export snapshot (JSON) で現在の時点を保存できます。

Pages は main のルートを静的配信します。ローカルではリポジトリのルートで `python -m http.server 8000` を実行し、localhost:8000 を開きます。画面には WebGL 2 と CDN 上の固定版 Three.js への接続が必要です。モデル計算とテストはネットワークから独立しています。

## 描画せずに実験する

Node.js 22 以降で `npm test` を実行できます。依存パッケージのインストールは不要です。以下はルートに置いた .mjs ファイルで実行できる例です。

```js
import { Simulation } from "./src/model/engine.js";
import { snapshot } from "./src/statistics.js";
const model = new Simulation({ seed: 42, population: 1000 });
for (let i = 0; i < 720; i++) model.step();
console.log(JSON.stringify(snapshot(model)));
```
