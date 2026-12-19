# Cloudflare での公開手順

このファイルは何をするか：このアプリを Cloudflare Workers（アプリを公開するサービス）に出す手順をまとめる。
**画面を作るだけなら、このファイルは読まなくて大丈夫です。** ふだんの開発（`npm run dev`）は今まで通りです。

2026-12-19 に、実際に公開して確かめた内容です。

## 今の状態

| | |
|---|---|
| 公開先のURL | https://rex-responsebattle.shiomizu.workers.dev |
| AI | 本物（`USE_MOCK=false`）。レスバは Gemini、掲示板と人物メモは Claude。キーは登録済み（`GEMINI_API_KEY`・`ANTHROPIC_API_KEY`） |
| 公開のしかた | 手元のPCからコマンドで出す（下の「公開する」） |
| PRごとのお試しURL | **まだ設定していない** |

## 仕組み

Next.js はそのまま使い、`@opennextjs/cloudflare` というアダプター（つなぎ役のライブラリ）で Cloudflare 用に変換しています。

| ファイル | 役割 |
|---|---|
| `wrangler.jsonc` | Cloudflare 側の設定（アプリの名前、環境変数など） |
| `open-next.config.ts` | アダプターの設定 |
| `.dev.vars` | 手元で Cloudflare と同じ環境を動かすときの環境変数（Git に上げない） |
| `public/_headers` | 表示を速くするための設定 |

## 手元で Cloudflare と同じ環境を動かす

公開する前に、Cloudflare の上で動くかを確かめたいときに使います。

```bash
# 最初の1回だけ：環境変数の見本をコピーする
cp .dev.vars.example .dev.vars        # Windows PowerShell は Copy-Item .dev.vars.example .dev.vars

npm run preview
```

表示されたURL（http://localhost:8787 など）をブラウザで開きます。止めるときは `Ctrl + C` です。

## 公開する

Cloudflare のアカウントに入れる人だけができます。

```bash
npx wrangler login     # 最初の1回だけ。ブラウザが開くのでログインする
npm run deploy
```

1〜2分で、上の公開先のURLに反映されます。

- 部屋と参加者を保存するデータベース（D1）は、最初の公開のときに自動で作られます。表も、最初に使われたときに自動で作られるので、準備のコマンドは要りません。
- Cloudflare のアカウントを複数持っている人は、どのアカウントに公開するかを聞かれて止まることがあります。そのときは、公開先のアカウントの ID を `CLOUDFLARE_ACCOUNT_ID` という環境変数に入れてから `npm run deploy` をやり直します（ID は `npx wrangler whoami` で見られます）。

## 自動で公開する（develop にマージされたら公開）

`.github/workflows/deploy.yml` が、develop に変更が入るたびに自動で公開します。動かすには、最初に 1 回だけ次の準備が必要です。

1. **Cloudflare のアカウントの持ち主**が、公開用の合言葉（API トークン）を作る
   - Cloudflare の画面右上の人のアイコン → 「API Tokens」 → 「Create Token」
   - テンプレートの「Edit Cloudflare Workers」を選び、権限に「D1 → Edit」を足す
   - 対象のアカウントは、公開先の 1 つだけにする
   - できたトークンは 1 回しか表示されません。チャットの公開チャンネルやコードには貼らないでください
2. GitHub に 2 つ登録する。リポジトリに書き込める人なら、ターミナルからできます（リポジトリの持ち主は、GitHub の画面の「Settings」→「Secrets and variables」→「Actions」からでも登録できます）
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN     # 聞かれたら、1 で作ったトークンを貼り付ける（画面には表示されません）
   gh secret set CLOUDFLARE_ACCOUNT_ID    # 公開先のアカウントの ID を貼り付ける（npx wrangler whoami で見られます）
   ```
3. develop に何かマージされると、「Actions」タブの「Deploy」が動いて公開されます（3〜4 分）。「Run workflow」ボタンで手動でも動かせます

- 登録する前は、公開せずにそのまま終わります（❌ にはなりません）。
- 公開に失敗すると、Discord に「❌ Cloudflare への公開に失敗しました」と通知が出ます。公開先は前の内容のまま残ります。
- トークンを止めたいときは、Cloudflare の「API Tokens」の画面で削除します。

## 本物の AI で動かす

1. API キーを Cloudflare に登録する（**キーはファイルに書かない**）
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```
   キーを聞かれるので貼り付けます。
   Discord でログインした人の「人物メモ」（`docs/discord-login.md`）と、掲示板の AI も使うときは、Claude のキーも登録します。
   ```bash
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
2. `wrangler.jsonc` の `"USE_MOCK": "true"` を `"false"` に変える
3. `npm run deploy` で公開し直す

> ⚠️ Gemini の無料枠でお金はかかりませんが、**1分あたり・1日あたりに使える回数に上限があります**。
> 本物の AI にすると、URL を知っている人は誰でも AI を呼べるので、使われすぎると発表中に上限に達することがあります。
> - QR コードは、発表の場やチーム内だけで共有する
> - 上限と使った回数は https://aistudio.google.com/rate-limit で確認できる
> - 上限に達するとバトルが「生成に失敗しました」になる。発表の直前は、練習で使いすぎない
> - 請求先（クレジットカード）は登録しない。登録すると有料プランになり、料金がかかることがある
> - 発表が終わったら `"USE_MOCK": "true"` に戻して公開し直す

## 困ったとき

| 状況 | どうする |
|---|---|
| `npm run preview` や `npm run deploy` が `EPERM`（権限エラー）で止まる | 前に動かした `npm run preview` が残っています。そのターミナルを `Ctrl + C` で止めてからやり直す |
| Windows で「WSL を推奨」という警告が出る | 警告だけで、ビルドと公開は Windows でも通ることを確認済みです |
| 「Cache Components are not fully supported」という警告が出る | `next.config.ts` の `cacheComponents` に対する警告です。今は動いています（下の「まだ確かめていないこと」を参照） |
| 公開したのに画面が古い | ブラウザを再読み込みする。直らなければ `npm run deploy` の最後に出たURLと同じか確認する |
| 公開を取り消したい | `npx wrangler delete` |

## まだ確かめていないこと

- **無料プランの計算時間の上限。** 無料プランは 1 回の処理で使える計算時間が 10 ミリ秒までです。公開して測ったところ、画面はほぼ 3〜8 ミリ秒、`/api/battle` は 6〜72 ミリ秒でした。60 回以上アクセスして失敗は 0 件でしたが、同時にたくさん使われたときの動きは確かめられていません。
- **本物の AI での動作。** ダミーでしか試していません。
- **`cacheComponents` をオフにするか。** アダプターが「まだ完全には対応していない」と警告を出す機能です。このアプリでは使っていないので、オフにしたほうが安全です。
- **PRごとのお試しURL。** Cloudflare に GitHub をつなぐ設定（Workers Builds）が別に必要です。この設定は、リポジトリの持ち主本人が Cloudflare の画面で操作する必要があります。
