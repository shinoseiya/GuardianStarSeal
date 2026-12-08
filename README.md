# 星封の守護者

横浜付近の実際の星空を使って遊ぶ、縦画面向けの星座結界防衛アクションです。季節を選び、魔物を魔法弾で迎撃し、早見盤を掲げて星座を再封印します。標準のプレイ時間は210秒です。

## 起動とビルド

Node.js 22 以降が使える環境で、このフォルダーを開いて実行します。依存パッケージのインストールやビルドは不要です。

```sh
node serve.mjs
```

ブラウザで http://127.0.0.1:4173/ を開きます。URLを直接開くと ES Modules と Service Worker が読み込まれます。初回は配信サーバーに接続してゲーム一式のキャッシュを作ります。

```sh
node --test tests/core.test.mjs
```

ブラウザの追加検証は `node tests/browser.mjs` で実行できます。Windows の既定は Microsoft Edge、その他の環境の既定は `chromium` です。別の Chromium 系ブラウザを使う場合は、その実行ファイルを環境変数 `STARWARD_BROWSER` に指定します。

## 公開

展開したこのフォルダーの中身を、GitHub Pages または HTTPS 対応の静的サーバーの公開ディレクトリに置きます。GitHub Pages では公開ブランチのルート、または `docs/` に中身を置き、そのフォルダーを Settings → Pages で選びます。アプリの参照はすべて相対パスなのでプロジェクトのサブパスから配信できます。サーバーで `.mjs` を `text/javascript`、`.webmanifest` を `application/manifest+json` として配信します。リンク先をスマートフォンで開き、ホーム画面へ追加できます。

配信ファイルを変更するときは `sw.js` の `CACHE` を更新します。開いている旧バージョンのタブを閉じ、次回起動すると更新が適用されます。端末の戦績は同じ配信元のブラウザに保存されます。

## ファイル構成

| ファイル | 内容 |
| --- | --- |
| `index.html`, `style.css` | タイトル、HUD、操作ボタン、設定・図鑑・戦績画面 |
| `manifest.webmanifest`, `sw.js` | インストール情報とオフラインキャッシュ |
| `src/config.mjs` | 観測地点、代表日、操作、判定、難易度、加護、イベント、得点 |
| `src/astronomy.mjs`, `src/catalog.mjs` | 時刻、天体座標、星の明るさと色、星表 |
| `src/game.mjs` | 結界の状態遷移、敵・魔法弾・塔、加護、イベント、ボス、得点 |
| `src/world.mjs`, `src/renderer.mjs` | WebGL の村と恒星、早見盤、魔法の描画 |
| `src/app.mjs`, `src/audio.mjs`, `src/save.mjs` | 操作と画面、Web Audio の音響、バージョン付き保存 |
| `data/`, `assets/` | 恒星カタログ、星座線、図鑑、紋章、杖とアプリアイコン |
| `tests/` | 天体、ゲームルール、セーブのテスト |

## 調整

`src/config.mjs` の `duration` がプレイ秒数、`alignment` が星の位置誤差・一致点数・維持時間、`warning` と `grace` が予兆・再襲来までの秒数です。`boss`、`enemies`、`blessings`、`events`、`scores` から戦闘と得点を調整できます。加護の重複上限は `limits` にあります。URLに `?debug` を付けると設定画面からプレイ秒数と封印維持秒数をその場で試せます。ゲーム開始時刻は21時JSTです。

- [操作説明書](操作説明書.md)
- [データ出典・ライセンス](出典とライセンス.md)
- [試作版の分析・実装一覧・検証結果](開発と検証.md)
