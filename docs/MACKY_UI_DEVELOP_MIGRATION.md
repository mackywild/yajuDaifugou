# 野獣大富豪 / Macky UI 2.0.3 移行

対象: develop (f38d409e0399cf1d4bd8b5643c61c5c13c828aca) のWebブラウザ版。main・Android・iOS・Javaゲームロジックは対象外。PR #42のレビュー済みHEAD d2a0f8c936e0ef3906eb9cf68edd340fb5933150 からVueアダプター以外の実行用13資産をGit blob同一内容で静的配布。Node/Vue/CDNの実行時依存なし。PR #42のmain向け変更は取り込まない。

## 部品対応
- 静的通常ボタン・タイトル・フロアメニュー: buttonClassで共通スタイル付与。DOM/ID/onclick/子要素/disabledを維持。設定画面でvariant変更時も再適用。
- 動的ボタン: createButton。コレクションカテゴリ: createMenu。
- 通知: createUI.toast、旧3200ms/単一通知の仕様維持。クラウド引継ぎ確認: createUI.confirmをawait、キャンセルはfalse。ロード/ダイアログ非対応時は従来UIへフォールバック。
- 進捗: createProgress（ミッション、プロフィール経験値）。ルール表示: createBadge。既存テキスト/数値維持。
- 結果一覧: createGrid（順位・名前・区分、元の順位順、首位マーク、読み取り専用。通常ページでは検索・ページ操作を非表示）。
- 既存入力はmky-inputを適用、設定値取得・ID・チェックボックス・制約維持。
- カード、対戦レイアウト、CPU演出、カットイン、ターン判定、Firebase/API/WebSocket/セーブ処理、ネイティブアプリは従来実装のまま。

## 検証
Node 20+で node --test tools/yaju-ui-integration.test.mjs。ローカルのdevelop向けサーバーでタイトル/Googleログイン、引継ぎ確認（OK/キャンセル）、設定、ソロ・チャレンジ・マルチ（PASS/PLAY/7渡し）、ミッション、コレクション、受取、結果、通知、スマホ幅、アセット404時フォールバックを確認。実機合格後にマージ。更新時は新バージョンの静的ディレクトリに資産を同期し、index.htmlの参照とテストのバージョンを更新する。
