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
