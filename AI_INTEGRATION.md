# 健康情報へのアクセス 0.5

個体向けの入力は perception.healthSignals の症状、本人の検査、入院に限定した健康情報を加える。真の感染状態、感染源、将来の経過予定を含めない。Observer の observe には疾病のある島で匿名の日別 surveillance 集計が加わる。

src/scientist.js の scientist(world) が受ける構造化命令を拡張した。op が surveillance なら日別観測を取得できる。疾病のある島の権限なしの results は観測に限定し、直接の compare、evaluate も制限する。ホストが scientist(world,{truth:true}) とした研究用の呼出しに限り、burden は真の集計と曲線、healthTable は table で選んだ表、evaluateHealth は estimate に指定した現在感染者数等の絶対誤差を返す。replicate は導入後の世界で runs 2〜10、steps 1〜10,000 の独立した複製を実行する。既存の set に疾病設定は開放しない。権限の選択は呼出し元の責任で、ブラウザの研究画面は研究者向けである。

---

# 高次判断と研究操作

AI タブで hybrid または llm を選び Apply を押す。Local test は公園を提案する非言語のテスト用実装。利用対象は先頭 N 人。非対象、通信中、予算切れ、検証失敗時は learning または utility に戻る。低層の移動と身体は常にエンジンが処理する。事前呼び出しは判断時のみで、モデル分の最短間隔と、任意のストレス閾値0.5を使う。回答は次に利用可能な判断時に再検証する。llm は検証済みの候補を採用し hybrid は候補に25点を加えて再選択する。

## 接続

src/ai.js の configure(world, settings, provider) に非同期 decide(input, {signal,model,version,maxTokens}) を実装した信頼できるアダプターを渡す。独自ホストでは POST /api/society/decide が {model,version,maxTokens,input} を受け取り次の出力を直接返す。公開 Pages にバックエンドはない。鍵はサーバ側でのみ管理する。送信先は同一オリジン固定、資格情報の送信・リダイレクトなし。インポート時は通信を再接続しない。OpenAI、Anthropic、Gemini、互換APIやOllamaへの変換、課金上限、認証、出力長制限は利用者側のゲートウェイで実装する。実サービスへの接続は未検証。

- 入力は id、personality、body、perception、needs、affect、goals、beliefs、recalled、actions、previous、constraints のコピー。地図全体、乱数、個体台帳は渡さない。
- 必須出力は action と整数 target の候補ペア。任意の intention は同じ活動、plan は候補ID最大3件、belief は既知の id と 0〜1 の quality、memory は参照した記憶番号、message は次の情報交換に使う既知の場所ID。追加キーは拒否する。信念・記憶は低確信の推論として扱う。移動や他者の書き換えはできない。
- 使用量は入力文字数÷4の切上げと回答予約256の合計見積もり。実トークンや料金ではない。最大呼び出し数、タイムアウト、同一入力64件のキャッシュを併用する。時刻も入力なので通常キャッシュヒットは少ない。
- 応答・採用記録は直近256件。応答に実行日時を含み、採用時刻はモデル分。設定変更前にログを出力する。開始点から同一条件で replay(world, tape) を呼び、通常通り進める。欠落したログは拒否する。外部処理中の接続や経過実時間は再現対象外。テスト7で採用結果と不正出力・タイムアウト・失敗時の挙動を検査する。

## Observer と Scientist

観測者には src/observation.js の observe(world, stride) の戻り値だけを渡す。既定は10人おき、座標は10単位、健康は整数に丸める。系統抽出には偏りがあり得る。評価側で evaluateEstimate(world, {health: 95}) のように平均健康、平均資源、移動人数、人口、有向関係数の絶対誤差を確認する。推定器本体は含まない。

研究者用には src/scientist.js の scientist(world) が返す関数へ下記のような JSON 命令を渡す。モデルへの直接参照を外部に渡さない。研究者は個体別結果を含む特権利用者であり、観測者にこの関数を与えない。完全な state と export は生成時の {truth:true} で許可する。root の条件変更・進行は拒否し、各8件までの世界と保存点、1回10,000ステップまでに制限する。研究AIの自動実行サーバや現実社会への妥当性評価は今後の課題。

```js
const ask = scientist(world, {truth:true});
ask({op:'state'});
ask({op:'observe',stride:5});
ask({op:'checkpoint',key:'start'});
for(const id of ['A','B']){
  ask({op:'fork',key:id,other:'start'});
  if(id==='B')ask({op:'set',id,changes:{contact:0.1}});
  ask({op:'run',id,steps:360});
  ask({op:'results',id});
}
ask({op:'compare',id:'A',other:'B'});
ask({op:'evaluate',id:'A',estimate:{health:95}});
ask({op:'export',id:'B',format:'csv'});
```
