# 決めたことの記録

「決めたこと / 理由 / 捨てた案」を短く残す。

## 2026-12-18 テストは Node.js 標準のテスト機能（`node --test`）で書く
- 決めたこと：`tests/*.test.ts` を `npm test` で実行する。対象は画面ではなくロジック（`lib/battle.ts`・`data/questions.ts`・`lib/mock.ts`）。CI でも実行する。
- 理由：新しいライブラリを入れずに済み、初心者の環境構築が増えない。初心者が触る質問データの書き間違いを、日本語のメッセージで知らせられる。
- 捨てた案：Vitest（見やすいがライブラリ追加になる）。画面を自動操作するテスト（Playwright など。手間に見合わない）。
- 注意：Node.js v22.18 以上が必要（TypeScript をそのまま実行する機能を使うため）。テストから `lib/` などを読み込むときは `../lib/battle.ts` のように拡張子まで書く。

## 2026-12-19 公開先を Vercel から Cloudflare Workers に変える（データも Cloudflare に置く前提）
- 決めたこと：Next.js はそのまま使い、アダプター `@opennextjs/cloudflare` で Cloudflare Workers に載せる。`npm run dev` などふだんの開発は変えない。公開用に `npm run preview`（手元で Cloudflare と同じ環境で動かす）と `npm run deploy` を足した。
- 理由：スマホ数台＋PC1台で遊ぶには「部屋」の仕組みが要り、Cloudflare の D1（データベース）と Durable Objects（部屋ごとに状態を持つ仕組み）が合う。これらは Cloudflare の上で動かす前提なので、公開先もそろえる。
- 捨てた案：Vercel + Supabase（公開は楽だが、部屋の仕組みは Cloudflare のほうが作りやすい）。vinext（Cloudflare 公式の別の載せ方。`next dev` が使えなくなり、初心者の手順が変わる）。
- 注意：
  - アダプターの都合で Next.js を 16.5.1 → 16.5.3 に上げた（16.5.2 以上が必要）。
  - `next.config.ts` の `cacheComponents` は、アダプターが「まだ完全には対応していない」と警告を出す。手元では動いたが、このアプリでは使っていない機能なので、オフにするか相談する。
  - Windows ではアダプターが「WSL 推奨」の警告を出す。手元のビルドと実行は Windows でも通った。
  - 無料プランは 1 回の処理の計算時間が 10 ミリ秒まで。実際に公開して確かめる必要がある（未確認）。

## 2026-12-19 「部屋」は D1（データベース）に保存し、PC の待機画面は 2 秒ごとに見に行く
- 決めたこと：部屋と参加者を D1 の 2 つの表（`rooms` / `participants`）に保存する。API は `/api/rooms`（作る）・`/api/rooms/[code]`（見る）・`/join`（参加）・`/start`（開始）。PC の待機画面（`/host`）は 2 秒ごとに部屋の状態を取り直す。1 部屋 4 人まで、部屋コードは 4 文字（まぎらわしい 0・O・1・I は使わない）。
- 理由：必要なのは「誰が参加したかを PC に出す」だけで、2 秒おきの確認で足りる。作りが単純で、動かなくなったときに原因を追いやすい。
- 捨てた案：Durable Objects ＋ WebSocket（すぐ反映されるが、仕組みが増える。待機画面には大げさ）。Supabase（公開先を Cloudflare にそろえたので使わない）。
- 注意：
  - 表は、最初に API が呼ばれたときに自動で作る（`CREATE TABLE IF NOT EXISTS`）。準備のコマンドを打たなくて済むようにするため。
  - `npm run dev` でも PC の中のお試しデータベースを使えるよう、`next.config.ts` に `initOpenNextCloudflareForDev()` を足した。
  - 3 人以上いるときの対戦ルールは未定。決まるまでは、先に参加した 2 人で今の 1 対 1 のバトルを動かす（`lib/roomRules.ts` の `pickFighters`）。
  - QR コードの表示のために、ライブラリ `qrcode`（と型定義の `@types/qrcode`）を追加した。ブラウザの中で描くので、会場の回線が不安定でも出る。捨てた案：外部の QR 画像サービス（回線や相手のサービス次第で出なくなる）。

## 2026-12-19 自動の公開は GitHub Actions で行う
- 決めたこと：develop に変更が入ったら、GitHub Actions（`.github/workflows/deploy.yml`）が Cloudflare に公開する。公開用のトークンとアカウントの ID は、リポジトリの Secrets に登録する。
- 理由：公開先がいつも最新の develop と同じになる。手元の PC から公開し忘れることがなくなる。
- 捨てた案：Cloudflare に GitHub をつなぐ方法（Workers Builds）。PR ごとのお試し URL も出せるが、Cloudflare の画面でリポジトリの持ち主本人が操作する必要があり、Cloudflare のアカウントとリポジトリの持ち主が別の人なので見送った。
- 注意：`wrangler.jsonc` にデータベースの番号（`database_id`）を書いた。書いていないと、自動の公開のときに別のデータベースが新しく作られるおそれがあるため。

## 2026-12-19 待機画面も「MBTI 風の性格診断」に見せる（レスバは始まるまで内緒）
- 決めたこと：PC の待機画面（`/host`）は「みんなのタイプ」として、名前・4文字のタイプ・4つの軸だけを出す。ステータス（論理力・煽り力など）は出さない。開始ボタンは「相性診断をはじめる」。ブラウザのタブに出る名前（`app/layout.tsx` の title）も「MBTI風 性格診断」に変えた。
- 理由：会場の画面でバトルが始まるまで、レスバだとばれないようにするため。タブの名前は、会場に映す PC にもスマホにも出る。
- 捨てた案：待機画面に名前だけを出す（診断の結果が集まる画面に見えず、かえって不自然）。
- 注意：公開先の URL（`rex-responsebattle.…`）には「responsebattle」が入っている。変えるには公開先の名前を変える必要があり、URL が変わるので、今回は変えていない。
