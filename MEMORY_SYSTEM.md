# 記憶

working は直近の知覚と参照番号、episodic は時刻順の経験、semantic は施設ごとの平均結果と混雑、social は相手別の交流記録。記憶は個体ごとに独立している。byPlace から既知の施設ごとに直近3件だけを検索し、関連性×確信度×重要度×半減補正の上位4件を参照する。

config.memory の既定値は capacity 32件、halfLife 720分、retention 2880分、consolidate 3経験ごと、recall 4件。追加・検索時に古いエピソードを除く。意味記憶の統計と要約は残る。テスト2で経験の効果、別試験で60件からの要約と忘却を確認する。将来は retrieve と remember の要約処理を埋め込み検索等に置き換えられる。現在は場所による検索に限る。
