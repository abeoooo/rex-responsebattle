# AI分身レスバ 🥊

QRコードからスマホで開いて、MBTI風の診断で「AI分身」を作り、分身同士がレスバ（口論）するWebアプリです（2人なら1対1、3〜4人なら乱戦）。
審判AIが発言を採点してHPを削り、勝敗が決まります。
MVPでは **1台のスマホで2人が順番に診断** します。

- Next.js（App Router）+ TypeScript + Tailwind CSS
- LLM：Google Gemini（無料枠で使う）
- デプロイ：Cloudflare Workers

---

## 1. はじめての環境構築

### ① Node.js を入れる
1. https://nodejs.org/ を開き、**LTS（推奨版）** をダウンロードしてインストール
2. ターミナル（Windows は「PowerShell」、Mac は「ターミナル」）を開いて確認：
   ```bash
   node -v   # v22.18 以上ならOK（古い場合は LTS を入れ直す）
   npm -v
   ```

### ② Git を入れる（まだの人だけ）
- Windows：https://git-scm.com/ からインストール
- Mac：ターミナルで `git --version` を打つと、入っていなければインストール案内が出ます

### ③ リポジトリを clone する
```bash
git clone <このリポジトリのURL>
cd rex-responsebattle
```

### ④ パッケージをインストール
```bash
npm install
```

### ⑤ .env.local を作る
`.env.example` をコピーして `.env.local` という名前にします。
```bash
# Mac / Git Bash
cp .env.example .env.local
# Windows PowerShell
Copy-Item .env.example .env.local
```
- **UIを作るだけなら `USE_MOCK=true` のままでOK**（APIキーは不要。ダミーのレスバが返ってきます）
- 本物のAIを使うときは `USE_MOCK=false` にして、`ANTHROPIC_API_KEY` に Claude のAPIキーを書きます（キーは経験者からもらう）
- ⚠️ `.env.local` は **絶対に Git に上げない**（`.gitignore` 済みです）

### ⑥ 開発サーバーを起動
```bash
npm run dev
```
ブラウザで http://localhost:3000 を開きます。
スマホ表示の確認は、Chrome で `F12` → 左上のスマホアイコン（デバイスツールバー）をクリック。

> `.env.local` を書き換えたら、`Ctrl + C` で一度止めて `npm run dev` し直してください。

---

## 2. 画面の流れ

```
/ トップ → /diagnosis 診断（P1 → P2） → /result 分身紹介 → /battle バトル → /winner 勝敗
```

スマホ数台＋PC1台で遊ぶときの入口（「部屋」の仕組み。いまは部屋づくりと待機画面まで）：

```
PC    ：/host 待機画面（QR と、みんなの診断結果） → 開始ボタン → /battle
スマホ：QR を読む → /join?room=部屋コード →（Discord でログイン）→ / トップ → 診断 → 分身を部屋に送る
スマホ（Discord のボタンから入るとき）：QR を読む → Discord のチャンネル → 「診断を始める」ボタン → / トップ → 診断 → 分身を部屋に送る
観客  ：「見るだけの人」用の QR（待機画面の小さい QR・バトル中の PC の右の列・投票中の PC）を読む → /watch 待ち画面 → /battle → /winner で投票
        （参加用の QR でも、満員・もう始まっている・「見るだけにする」を押したときは /watch へ進む）
レスバのあと：スレッドのいちばん下に投票の欄が出る（読み返しながら投票できる。PC は票の数・残り時間・「今すぐ結果発表」）→ 締め切ったら全員が自動で /winner の結果へ
```

- 勝敗は、みんなの票で決める（同票なら残りHP、0票ならAIの採点＝残りHP）。レスバ中のHPと審判コメントは、今までどおり AI の採点。ルールは `lib/vote.ts`
- 投票は、最後の発言から60秒で自動で締め切る。PC の「今すぐ結果発表」で早く締め切れる。自分の分身には投票できない
- 部屋を使わずに遊んだとき（1台のスマホ・見本のバトル）は、投票なしで残りHPで決める

- 待機画面とスマホの画面は、レスバだとばれないように「MBTI 風の性格診断」に見せている（バトルが始まるまで内緒）。画面の文言に「分身」「レスバ」「バトル」などを入れない
- Discord ログインは、設定（`DISCORD_CLIENT_ID` と `DISCORD_CLIENT_SECRET`）があるときだけ動く。ないときはログインなしで今まで通り遊べるので、画面の開発には要らない（くわしくは [docs/discord-login.md](docs/discord-login.md)）
- 1つの部屋に入れるのは 4 人まで。バトルには部屋にいる全員が出る（2 人なら 1 対 1、3〜4 人なら全員が同じスレッドで言い合う乱戦。ルールは `lib/battle.ts`）
- スマホから分身を部屋に送るには、`lib/roomClient.ts` の `submitAvatarToRoom(avatar)` を呼ぶ（使い方はファイルの先頭に書いてある）

## 3. ファイル構成と担当

| ファイル | 中身 | 担当 |
|---|---|---|
| `app/page.tsx` | トップ画面 | 初心者A |
| `app/diagnosis/page.tsx` | 診断画面 | **初心者A** |
| `app/result/page.tsx` | 分身の紹介画面 | 初心者A |
| `data/questions.ts` | 質問と「回答→ステータス」変換 | 初心者A（質問の中身）＋経験者 |
| `data/characters.ts` / `public/characters/` | 診断のタイプごとのキャラ（名前・口ぐせ・イラスト）。イラストの作り方は `docs/characters.md` | 経験者 |
| `app/battle/page.tsx` | バトル画面 | **初心者B** |
| `app/winner/page.tsx` | 勝敗画面 | 初心者B |
| `components/` | HPバー・吹き出し・ボタンなどの部品 | 初心者B（見た目の調整） |
| `app/api/battle/route.ts` | API（LLM呼び出し・リトライ・ダメージ計算） | **経験者1** |
| `lib/battle.ts` | ダメージ計算・勝敗判定（バランス調整） | 経験者1 |
| `lib/prompt.ts` | LLMへの指示文・お題 | **経験者2** |
| `lib/mock.ts` | APIキーなしで使うダミーデータ | 経験者2 |
| `app/host/page.tsx` | PC の待機画面（QR・参加者の一覧・バトル開始） | 経験者 |
| `app/join/page.tsx` | スマホの入口（QR を読むと開く） | 経験者 |
| `app/api/rooms/` | 部屋の API（作る・見る・「診断中」と知らせる・参加する・前に診断した人を呼ぶ・始める） | 経験者 |
| `lib/roomStore.ts` / `lib/roomRules.ts` | 部屋の保存（データベース）と、部屋のルール（人数など） | 経験者 |
| `lib/roomClient.ts` | 画面から部屋を使うための関数 | 経験者 |
| `lib/sharedBattle.ts` | PC が作ったレスバを、スマホにも見せるときのチェック | 経験者 |
| `lib/vote.ts` / `app/api/rooms/[code]/vote/` | レスバのあとの投票（締め切り・票から勝者を決める）と、その API | 経験者 |
| `app/watch/page.tsx` | 観客（見るだけの人）の待ち画面 | 経験者 |
| `components/QrCode.tsx` | URL を QR コードにして出す部品 | 経験者 |
| `components/VotePanel.tsx` | 投票の欄（バトル画面のスレッドの下と、勝敗画面で使う） | 経験者 |
| `app/api/auth/` / `lib/authServer.ts` / `lib/authRules.ts` | Discord ログイン（名前とアイコンをもらう） | 経験者 |
| `lib/authClient.ts` | 画面からログイン中の人（名前・アイコン）を調べる関数 | 経験者 |
| `lib/profileHints.ts` / `lib/profileStore.ts` / `lib/profileServer.ts` | Discord のプロフィールから集める、性格を推測する材料 | 経験者 |
| `lib/persona.ts` / `lib/personaServer.ts` | 人物メモ（材料から AI がまとめる、その人らしさの短いメモ。台本を作る AI に渡す） | 経験者 |
| `app/api/discord/` / `lib/discordRules.ts` | Discord のチャンネルに出す「診断を始める」ボタン（押すと、名前とアイコン付きで参加できる） | 経験者 |
| `types/index.ts` | 型定義（Avatar / Turn / Battle） | 経験者（変えるときは全員に共有） |
| `context/GameContext.tsx` | 画面をまたいでデータを保持する仕組み | 経験者 |

### 初心者さんへ：まずはここだけ見ればOK
- 担当の `page.tsx` の **見た目（Tailwind の className）** を自由に変えてください
- データは `useGame()` で取れます：
  ```tsx
  const { avatars, battle } = useGame();
  avatars[0].name          // プレイヤー1の分身の名前
  avatars[0].stats.logic   // 論理力（1〜10）
  battle.turns[0].text     // 最初の発言
  ```
- 型（データの形）は `types/index.ts` に日本語コメント付きで書いてあります
- 困ったらすぐ経験者に聞く！ 30分ハマったら聞くルールにしましょう

---

## 4. Git の基本（作業の流れ）

👉 **くわしい手順は [GIT_GUIDE.md](GIT_GUIDE.md) を見てください**（初心者向けに1から説明しています）

**main と develop に直接 push しない** のがルールです。作業は develop から自分のブランチを作って行います。

```bash
git checkout develop               # ① develop に切り替える
git pull origin develop            # ② 最新を取り込む
git checkout -b feature/battle-ui  # ③ 自分のブランチを作る
# ④ コードを修正する
git add .                          # ⑤ ステージング
git commit -m "変更の内容を記述"     # ⑥ コミット
git push origin feature/battle-ui  # ⑦ プッシュ
```

⑧ GitHub でプルリクエストを作る（**base は `develop`** にする）

---

## 5. API について（経験者向け）

`POST /api/battle`
```jsonc
// リクエスト
{ "avatars": [Avatar, Avatar] }
// レスポンス
Battle  // { avatars, turns: Turn[], winner: 0 | 1 | "draw" }
```

- LLM を **1回だけ** 呼び、3往復（6発言）＋審判の採点をまとめてJSONで生成
- 失敗したら **少し待って最大2回やり直す**
- ダメージは `lib/battle.ts` で計算：`審判の点数合計 × 攻撃側の倍率 ÷ 防御側のメンタル係数`
- `USE_MOCK=true` なら LLM を呼ばず `lib/mock.ts` を返す
- Discord でログインした人には「人物メモ」（`avatar.persona`）が付いていることがあり、そのときは指示文に「本人らしさ」として入る（くわしくは `docs/discord-login.md`）
- モデルは Claude Haiku 5.5（`claude-haiku-5-5`。環境変数 `BATTLE_MODEL` で変更可）。Anthropic の SDK（`@anthropic-ai/sdk`）で呼ぶ
- 返事の JSON の形（JSON スキーマ）を指定しているので、形の崩れた返事は来ない。AI が断った・混雑していた・返事が空だったときは、少し待って最大2回やり直す
- お金：1回のレスバ（台本＋要約）で AI を2回呼ぶ。Haiku 5.5 なので1回あたり1円もかからないくらい

## 6. デプロイ（Cloudflare）

公開先：https://rex-responsebattle.shiomizu.workers.dev

👉 **くわしい手順は [docs/cloudflare-setup.md](docs/cloudflare-setup.md) を見てください**（画面を作るだけなら読まなくて大丈夫です）

- 公開するとき：`npm run deploy`（Cloudflare のアカウントに入れる人だけ）
- 公開前に手元で確かめるとき：`npm run preview`

## 7. よく使うコマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー起動 |
| `npm run build` | 本番ビルド（PRを出す前に通るか確認） |
| `npm run lint` | コードのチェック |
| `npm run preview` | Cloudflare と同じ環境で手元で動かす（公開前の確認用。先に `.dev.vars.example` を `.dev.vars` にコピーする） |
| `npm test` | テスト（計算や質問データが壊れていないかを自動で確認） |

## 8. テスト

テストは「コードが思った通りに動くか」を自動で確かめる仕組みです。`tests/` フォルダに入っています。

```bash
npm test
```

✔ が並べば成功、✖ が出たら失敗です。失敗したときは、どこが違うかが日本語で表示されます。

| ファイル | 何を確かめるか | いつ実行するか |
|---|---|---|
| `tests/questions.test.ts` | 質問データの書き間違い、ステータスが 1〜10 に収まるか | **診断の質問を書き換えたとき** |
| `tests/battle.test.ts` | ダメージ計算・HPの推移・勝敗判定 | `lib/battle.ts` の数字を変えたとき |
| `tests/mock.test.ts` | ダミーのレスバが本物と同じ形か | `lib/mock.ts` を変えたとき |

- PR を出すと、GitHub が自動で `npm test` を実行します（CI）。❌ が付いたら「Details」を開いてエラーを読みます
- 画面の見た目（`page.tsx` の className）を変えるだけなら、テストを書く必要はありません
- テストを足すときは、`tests/battle.test.ts` をまねして `test("こうなるはず", () => { ... })` を増やします
