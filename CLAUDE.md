@AGENTS.md

# Disstter（AI分身レスバ）

ハッカソン用のWebアプリ。スマホで診断 → AI分身を2体作る → 分身同士がレスバ → 審判AIが採点して勝敗。
4人チーム（経験者2人・初心者2人）で1日で作る。使う人の多くは初心者なので、説明は日本語でやさしく、専門用語には一言説明を添える。

## コマンド
- `npm run dev` 開発サーバー（http://localhost:3000）
- `npm run build` 本番ビルド。作業の最後に必ず通ることを確認する
- `npm run lint` コードチェック
- `npm test` テスト（`tests/` の中。ロジックを変えたら実行する）

## 構成
- `app/*/page.tsx` 各画面（/ → /diagnosis → /result → /battle → /winner）
- `app/api/battle/route.ts` LLM呼び出し・JSONリトライ・ダメージ付与
- `lib/battle.ts` ダメージ計算と勝敗判定（ダメージは LLM ではなくここで計算する）
- `lib/prompt.ts` LLMへの指示文とお題 / `lib/mock.ts` ダミーデータ
- `data/questions.ts` 診断の質問と回答→ステータス変換
- `types/index.ts` 型定義（Avatar / Turn / Battle）
- `context/GameContext.tsx` 画面をまたぐ状態。画面からは `useGame()` で読み書きする
- 担当表は README.md の「3. ファイル構成と担当」

## ルール
- 頼まれた画面・ファイルだけを変更する。担当外のファイル（特に `types/index.ts`, `app/api/`, `context/`）を変える必要があるときは、変更前にユーザーに確認する
- 新しいライブラリを入れない。必要そうなときは理由を説明して確認する
- APIキーはサーバー側（`app/api/`）でだけ環境変数から読む。コードに直接書かない。`.env.local` はコミットしない
- UIの開発・動作確認は `USE_MOCK=true` で行う（APIキー不要）
- 各ファイルの先頭に「このファイルは何をするか」を日本語コメントで書く。読みやすさ優先
- スマホ縦画面が前提。画面は `components/Screen.tsx` で囲み、スタイルは Tailwind の className で書く

## Git
- main と develop に直接コミット・push しない。作業は develop から切った `feature/○○` ブランチで行う
- コミットや push は、ユーザーに頼まれたときだけ行う
- PR の base は `develop`
- 手順の説明が必要なときは GIT_GUIDE.md に沿って案内する
