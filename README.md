# Daifugo v0.4.4 — 8-PLAYER UPDATE

Java 21 + Spring Bootをゲームサーバーの正本とし、PCブラウザ / Android / iPhoneでクロスプレイできるオンライン大富豪です。

v0.4.4では対戦人数上限を8人へ拡張しました。マルチプレイは2〜8人、CPU戦は人間1人 + CPU1〜7人に対応します。
8人時でも配牌・手番・特殊ルール・順位1〜8位を同じGameEngineで処理し、Android/iOSの多人数表示もスクロール対応しています。

## ゲームモード

### 🌐 マルチプレイ
- PCブラウザ / Android / iPhoneクロスプレイ
- 2〜8人
- 部屋作成 / 8文字ルームID参加
- ホストによるゲーム開始

### 🤖 CPU戦【ひとりでイク】
- 人間1人 + CPU 1〜7人
- 作成直後にゲーム開始
- Android CPU戦は端末内ゲームコアで完全オフライン進行
- 難易度: **簡単 / 普通 / 難しい / N-GOD**
- ジョーカー枚数・特殊ルールを対戦ごとに設定可能

CPU戦の詳細仕様は [`CPU_BATTLE_SPEC.md`](CPU_BATTLE_SPEC.md) を参照してください。

## CPU難易度

| 難易度 | 実装 |
|---|---|
| 簡単 | 合法手からほぼランダム |
| 普通 | 手札削減・強札温存・上がりを考慮。一定確率でミス |
| 難しい | 相手残枚数、手札構造、8切り、7渡し等を考慮するヒューリスティック |
| N-GOD | 自己対戦で学習した38特徴量MLP + 難しいCPUの安全項 |

N-GODは5,000ゲーム・278,188 state-actionサンプルで学習済みです。学習手順と再生成方法は [`tools/ml/README.md`](tools/ml/README.md) を参照してください。

### N-GODベンチマーク

各CPUを「難しいCPU × 3」と4,000ゲームずつ対戦させた検証結果:

```text
簡単     1位率  5.3%   平均順位 3.309
普通     1位率 23.0%   平均順位 2.503
難しい   1位率 25.9%   平均順位 2.485
N-GOD    1位率 31.3%   平均順位 2.173
```

全難易度でdeadlock=0。1位率・平均順位とも **簡単 < 普通 < 難しい < N-GOD** の順序を確認しています。

※上記N-GODベンチマークは従来の4人戦データです。v0.4.4では8人戦での機能動作と完走性を確認していますが、5〜8人戦専用の強さ再ベンチマークは未実施です。

## CPU戦で設定できるルール

- CPU人数: 1〜7人
- ジョーカー: 0〜2枚
- 革命
- 8切り
- マーク縛り
- 7渡し
- 野獣ルール
- Jバック
- 禁止上がり

野獣ルールON時は成立条件のため8切りも必須として、Web / Android / iOS / サーバーすべてで同じ制約を適用します。

## Android UIアセット

Android版は次の差し替え式アセットを使用します。ファイル未配置でもビルド可能です。

- `android/app/src/main/res/drawable/title_screen.png` / `.jpg` / `.webp`
  - 起動直後の「TAP TO START」タイトル背景
- `android/app/src/main/res/raw/yaju_bgm.mp3` / `.wav`
  - 野獣対象者が発生した瞬間からループする専用BGM
- `android/app/src/main/res/raw/yaju_available.mp3` / `.wav`
  - 野獣対象化カットインSE
- `android/app/src/main/res/raw/yaju_success.mp3` / `.wav`
  - 野獣上がり成功SE

野獣BGMはゲーム中に `ACTIVE` または `EIGHT_PLAYED` のプレイヤーがいる間だけ再生し、対象者がいなくなるかゲーム終了・画面破棄時に停止します。

## 共通ゲーム機能

- 2〜8人対戦
- シングル / ペア / 3枚 / 4枚 / 階段
- 革命
- 8切り
- 7渡し
- マーク縛り
- ジョーカー単体 / 同一ランク組み合わせのワイルドカード（ペア / 3枚 / 4枚）
- **ジョーカー入り階段**（同一マークの自然札2枚以上とJOKER1〜2枚で欠けた数字を補完）
- スペード3返し
  - JOKERをスペード3で返した場合、そのスペード3は場が流れるまで絶対最強札となり、他のカードは出せない
  - 通常出しのスペード3は通常の「3」として扱う
- 2 / 8 / ジョーカー / スペード3の禁止上がり → 反則最下位
- 野獣ルール
  - 8+10所持で対象化
  - 7渡しによる対象伝播
  - 8/10保持義務
  - 最終手札を8×N + 10×Mに整え、残り8全枚→残り10全枚で野獣上がり
  - 違反上がりは反則最下位
  - 全端末共有音声イベント
- 順位判定

### ジョーカー入り階段の判定

- 例：スペード5 + JOKER + スペード7 は 5-6-7 として提出可能
- 例：スペード5 + スペード6 + JOKER は通常時5-6-7（強弱反転時4-5-6）
- 例：ハート5 + ハート8 + JOKER2枚は 5-6-7-8 として提出可能
- 自然札のマークは同一であること。マーク違いや2→3の折り返しは不可
- 補完可能な数字が複数ある場合、実効的に最強となる区間を自動採用（通常は高い数字、革命/Jバック中は低い数字）
- 返しは既存の階段ルールに従い、場の階段の範囲と重複しない場合のみ可能
- 7渡し・8切り・Jバックなどの特殊効果は**実際に提出した自然札**で判定。JOKERの代用先の数字では発動しない
- 自然札1枚 + JOKER2枚は従来通りトリプル優先（階段への解釈はしない）

## セキュリティ / 通信

- `DAIFUGO_PASSWORD` 必須
- HTTPセッションによる本人紐付け
- 他プレイヤーの手札秘匿
- CSRF保護
- ログイン試行回数制限
- 無操作ルームTTL
- RESTをゲーム操作の正本に使用
- WebSocketは `STATE_CHANGED` 通知専用

## 公開版 HTTPS 化（2026-10 セキュリティ対応）

公開Web版の接続先は `https://yaju-daifugou.com` です。取得済みのConoHa VPSドメインを使い、CaddyでTLS終端して127.0.0.1:8080のSpring Bootへ中継する構成を用意しました。

- Spring Boot 3.5.16 + 埋め込みTomcat 10.1.61へ更新
- ブラウザのWebSocketはHTTPS時に自動的にWSSを使用
- Android/iOSの既定接続先もHTTPSドメインへ変更
- Androidリリース版の平文HTTP通信を禁止（デバッグ版はLAN試験に対応）
- VPS/DNS/証明書の**本番適用は別途サーバー上で実施**

設定手順と動作確認項目: [deploy/HTTPS_DEPLOYMENT.md](deploy/HTTPS_DEPLOYMENT.md)

## サーバー起動

Java 21を使用してください。

### macOS / Linux

```bash
export DAIFUGO_PASSWORD='十分に長いパスワード'
./gradlew bootRun
```

### Windows CMD

```bat
set DAIFUGO_PASSWORD=十分に長いパスワード
gradlew.bat bootRun
```

既定ポートは8080です。

## Android

Google Playストアテスト用のapplicationIdは `jp.YajuDaifugou.app` です。
ストアテスト手順: [`android/STORE_TEST.md`](android/STORE_TEST.md)

詳細: [`android/README.md`](android/README.md)

実機からはサーバーPCのLAN内IPを指定します。

```text
http://192.168.1.20:8080
```

Android Emulatorでは通常:

```text
http://10.0.2.2:8080
```

## iPhone / iOS

詳細: [`ios/README.md`](ios/README.md)

```bash
brew install xcodegen
cd ios
./generate-project.sh
open DaifugoIOS.xcodeproj
```

## GitHub Actions

- `Server Test`: Java 21 / Spring Boot / JUnit
- `Android APK`: v0.4.3 debug APK
- `iOS Build`: XcodeGen + iOS Simulator build

## 野獣ルール音声

音声ファイル自体は同梱していません。

Android:

```text
android/app/src/main/res/raw/yaju_available.mp3
android/app/src/main/res/raw/yaju_success.mp3
```

iOS:

```text
ios/DaifugoIOS/AudioResources/yaju_available.mp3
ios/DaifugoIOS/AudioResources/yaju_success.mp3
```

詳細: [`YAJU_RULE_SPEC.md`](YAJU_RULE_SPEC.md)



## v0.4.3 J-BACK

- 野獣上がりは `8×N + 10×M` に対応。残り8を全枚まとめて出した後、残り10を全枚まとめて出して上がれる
- Jバックを追加。場が流れるまで強弱を反転し、革命中は反転を相殺
- 通常状態のJバックでは3が最強、革命+Jバックでは2が最強
- J提出時に全端末へ「バック気持ちいい」カットイン
- 通常状態のJバック直後、次プレイヤーが単体3を出した場合に「早漏」カットイン
- CPU / Web / Android / iOSのルール設定と状態表示に対応

詳細は [`DAIFUGO_V0.4.3_RELEASE.md`](DAIFUGO_V0.4.3_RELEASE.md) と [`V0.4.3_REVIEW_REPORT.md`](V0.4.3_REVIEW_REPORT.md) を参照してください。

## v0.4.2 Premium Table

- 市販トランプを意識したオリジナル表面デザイン
- 濃紺×金のオリジナル裏面デザイン
- 相手の手札は枚数テキストではなく、裏向きカードを実枚数ぶん重ねて表示
- 7渡し演出ではカード内容を公開せず裏向き表示
- 7渡しの行動ログもカード内容を記録せず、渡した枚数だけ表示
- 野獣対象確定時に全画面カットインを表示。初期配牌時と7渡しによる途中確定の両方に対応
- プレイヤー/CPUに固有アイコンを割り当て。同一卓4人で顔重複なし
- CPU行動ログを直近6件表示
- 野獣カットイン中はCPU進行を一時停止し、演出がスキップされないよう制御

詳細レビューは [`V0.4.2_REVIEW_REPORT.md`](V0.4.2_REVIEW_REPORT.md) を参照してください。

## v0.4.1 CPUプレイ演出

CPU戦では各CPUの行動を次の順序で表示します。

```text
CPUの手番
  ↓
思考中表示
  ↓
選択カードを公開
  ↓ 約3秒
CPU側からテーブル中央へカード移動
  ↓
場札・手番を確定表示
```

- PLAY: 約3秒のカード移動モーション
- PASS: 約1.5秒のPASS表示
- 7渡し: 約2秒の譲渡モーション
- v0.4.2では直近6手へ拡張
- 演出中は人間の操作を無効化し、CPU内部状態との競合を防止

## v0.4.0検証

- Java 21ゲームコア + CPU実装: compile PASS
- CPU機能スモーク: PASS
- Web JavaScript構文: PASS
- Swift Models / REST / WebSocket層: typecheck PASS
- ランダム設定自己対戦300ゲーム: deadlock 0（16,840 state-action）
- 難易度ベンチマーク: 各4,000ゲーム、全難易度deadlock 0
- 全ゲーム/CPUテストソース: Java 21型・構文チェック PASS

この実行環境ではGradle distributionを外部取得できないため、最終 `./gradlew test` / Android APK / Xcode buildはGitHub Actionsまたはローカル開発環境で実行してください。

## 3Dルールマニュアルのビルド（PC Webのみ）

3Dルールマニュアルは Three.js `0.180.0` を npm で固定し、Vite `6.4.6` で **ブラウザ配信用の単一ESモジュール**にバンドルします。通常のSpring Bootサーバー起動やAndroid/iOSのビルドにNode.jsは不要です。

```bash
# Node.js 22（または20.19以降）を推奨
npm ci
npm run build:3d
# Javaサーバーは従来どおり
./gradlew bootRun
```

- 編集するソース: `src/main/resources/static/js/rule-theater-3d.js`
- バンドル定義: `vite.rule-theater.config.mjs`
- ブラウザが読む生成物: `src/main/resources/static/js/rule-theater-3d.bundle.js`
- `package-lock.json` と生成物は **Git管理対象**。デプロイ先のJavaサーバーではnpmを実行しません。
- `refDev` と `deskDevlop` への変更およびPRでは `.github/workflows/build-rule-theater.yml` がビルドを再現し、Git管理された配信用JSと一致するかを検証します。CIはファイルを更新・コミットしません。
- 依存更新は開発側で `npm install` により `package-lock.json` を更新し、`npm ci && npm run build:3d` で生成物を更新したうえで3ファイルを一緒にコミットしてください。
- WebGL非対応やJSの読み込み失敗時はCSSフォールバックが継続動作します。
- 依存関係を更新するときは `package.json` のバージョンを変更し、生成物・ロックファイル・Web自動テスト結果を合わせてレビューしてください。

旧 `js/vendor/three.core.js` / `three.module.js` は削除済みです。MITライセンス全文は `js/vendor/THREE_LICENSE.txt` に保持し、配信用バンドルにもライセンス表示を含めています。

## Web画面ファイル構成（リファクタリング③）

PCブラウザ版はSpring Bootが静的ファイルをそのまま配信します。メイン画面に新たなフロントエンドビルド工程は不要です。

- `src/main/resources/static/index.html`：HTML構造、CSSとJavaScriptの読み込み順を管理
- `src/main/resources/static/styles/game.css`：ゲーム・共通画面のスタイル
- `src/main/resources/static/styles/rule-theater.css`：3Dルールマニュアル専用のスタイル
- `src/main/resources/static/js/game.js`：従来の画面制御・グローバル関数（通常のclassic script）
- `src/main/resources/static/rule-theater-scenarios.js`、`rule-theater-timeline.js`、`rule-theater-ui.js`：ルールマニュアル関連
- `src/main/resources/static/js/rule-theater-3d.bundle.js`：Viteビルド済みのThree.jsモジュール

インラインのイベントハンドラとの互換性のため、`js/game.js` は `type="module"` に変更しないでください。分割後のソースを検証する既存テストは `tests/web-source.cjs` 経由で参照し、実ページが外部アセットを正しい順序で読み込むことは専用テストで確認しています。
