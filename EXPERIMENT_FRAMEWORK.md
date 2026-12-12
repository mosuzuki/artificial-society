# 島の対照実験 0.4

Island で設定し Create island を押すと初期時点で停止する。Lab で保存して比較する。個別の介入では Shop supply の既定値0をクリアする。空欄は親の設定を維持する。

| 実験 | 設定 | 適用時点 |
|---|---|---|
| A 配置 | spacing, facilities, districts | 新規作成直後のtick 0 |
| B 交通 | vehicles, lines, capacity, headway, first, last, fare, rain | 分岐時 |
| C 活動 | workStart, schoolStart, close（0時からの分） | 分岐後の判断・入場時 |
| D 密度 | area, population、APIではdensityも指定可能 | 新規作成直後のtick 0 |
| E 適応 | policy を learning と utility で比較 | 分岐後の新規判断 |

A・Dは形状や人口が変わるため、同じ初期シードと設定から再生成する。途中で建物や個体を移す機能はない。再生成では同一IDの同一性を仮定せず、changedGoals を欠値にする。その他の条件では進行中の旅行や接触も引き継ぐ。windowPartners、windowNearMinutesPerPerson、windowDensity は分岐後の窓だけを用い、その他の累計には分岐前が含まれる。長期試験は出力の window.partial を確認する。

[実行例の数値](docs/results/island-experiments.json) は scripts/island-experiments.js で生成した。UIの保存対象は0.4の島のみ。過去の0.3保存点はNodeのrestoreで旧地図として再開できる。

---

以下は0.3の仕様・検証記録。変更点は上の0.4の記述を優先する。

# 反実仮想比較

Lab の Save checkpoint で IndexedDB に保存。Restore、Fork、Import は一時停止して開く。開いている世界は自動保存されない。Export current は任意で gzip 圧縮する。旧版の出力は乱数・学習状態を含まず復元できない。現在の画面は人口1,000人の同一版専用。任意人口は Node で扱える。

Compare は選択中の保存点から対照と介入を別 Worker で並列に進める。最初の対は保存時の乱数状態、以後は保存乱数に反復番号×2654435761を加えた32ビット値を対内で共有する。分岐後に乱数消費順はずれ得る。B−A を表示し、両群の個体値と条件を JSON 出力する。既定の介入は全店の供給停止。空欄で設定を維持する。供給低下は食物と水分補給、成功評価に作用する。接触確率係数、方策を変更可能。

テスト5・6で途中再開と独立した3世界、2対の比較を検査する。個体別に指定した方策が世界設定に優先し、行動中の契約は次の判断まで残る。現段階は同一初期人口に条件付けた比較である。初期人口自体の反復と統計的推論は別途必要。
