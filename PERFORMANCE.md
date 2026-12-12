# ブラウザ実測 · 0.3.0

2026-12-12、Linux のヘッドレス Chromium 158.0.8127.0、1280×800、WebGL 2、ANGLE SwiftShader（ソフトウェア描画）。人口1,000人。測定コードは [scripts/browser.py](scripts/browser.py)、数値は [browser.json](docs/results/browser.json)。

| 条件 | 計測時間 | 速度 | 終了時の使用JSヒープ |
|---|---:|---:|---:|
| 3D・5×・seed 42 | 5.03秒 | 80フレーム、15.90 FPS | 25.09 MB |
| 描画なし・42 | 370.5 ms | 1,943 tick/秒 | 44.36 MB |
| 描画なし・43 | 301.3 ms | 2,390 tick/秒 | 81.20 MB |
| 描画なし・44 | 297.0 ms | 2,424 tick/秒 | 54.75 MB |

3Dはリセット後のウォームアップ1.2秒を経て requestAnimationFrame を数えた。描画なしは別ページ内で初期化を除いた720 tick（モデル6時間）を3シード連続計測。中央値301.3 ms。メモリは performance.memory.usedJSHeapSize の時点値で、10進MB。前試行の未回収分を含み、ピーク、プロセス全体やGPUの使用量ではない。通常のGPU環境や長期実行の保証には使えない。

計算を0.5分刻みとし、判断は予約時、対人接触は30 tickごとに施設索引から抽出する。記憶と時系列は件数を制限する。画面の Headless はフレームごとに約10 msの一括計算を行うため、上の描画なしの計算速度とは異なる。比較は2つのWorkerに同じ保存点を複製する。1,000人の720 tickでJSONは約22.5 MB。ファイル作成中・比較中は複製分のメモリも必要になる。

Python Playwright と Chromium を用意し、ルートから `python scripts/browser.py` を実行する。CHROMIUM で実行ファイル、URL で検査対象を指定できる。代理接続環境のみテスト用の証明書設定を使用した。次は低メモリ端末、長期間、実GPUで測定する。
