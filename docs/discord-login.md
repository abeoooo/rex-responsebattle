# Discord ログインの準備

このファイルは何をするか：参加者が Discord でログインできるようにするための、最初の1回だけの準備を説明する。
**画面を作るだけなら、この準備は要りません**（設定がなければ、ログインなしで今まで通り動きます）。

## 何ができるようになるか

- QR を読んだあと、「Discord でログインする」ボタンをはさむ。スマホでは、ボタンを押すと Discord のアプリが開く（アプリが入っていなければ、ブラウザでログインする）
- 参加者の名前とアイコンが、Discord のものになる（PC の待機画面に出る）
- 同じ人は、1つの部屋に1回だけ参加できる

Discord からもらうのは **名前とアイコンだけ** です。メールアドレスや、入っているサーバーは見ません。

## 準備（アプリの持ち主が、最初に1回）

### 1. Discord にアプリを登録する
1. https://discord.com/developers/applications を開き、**New Application** を押す
2. 名前を付ける。**許可の画面に表示されるので、「タイプ診断」など、レスバだと分からない名前にする**
3. 左の **OAuth2** を開く
4. **Redirects** に、次の2つを追加して保存する
   - `https://rex-responsebattle.shiomizu.workers.dev/api/auth/discord/callback`（公開先）
   - `http://localhost:3000/api/auth/discord/callback`（手元で試すとき）
5. **Client ID** をコピーする（公開されてよい値）
6. **Client Secret** は **Reset Secret** で発行する（**秘密の値。コードやチャットに貼らない**）

### 2. 公開先（Cloudflare）に設定する
- `wrangler.jsonc` の `vars` に `"DISCORD_CLIENT_ID": "コピーした ID"` を書く
- Client Secret は、ターミナルから登録する（聞かれたら貼り付ける。画面には表示されません）
  ```bash
  npx wrangler secret put DISCORD_CLIENT_SECRET
  ```

### 3. 手元で試すとき
`.env.local` に、次の2行を足して `npm run dev` を動かし直します。
```
DISCORD_CLIENT_ID=コピーした ID
DISCORD_CLIENT_SECRET=発行した Secret
```

## Discord のチャンネルのボタンから入る（おすすめ）

上の「Discord でログイン」は、iPhone ではブラウザの中で開くので、メールアドレスとパスワードを聞かれることがあります
（Discord が、ログイン用のリンクからはアプリを開かない設定にしているため。こちらでは変えられません）。

そこで、Discord のチャンネルに「診断を始める」ボタンを出して、そこから入ってもらう方法を用意しています。
ボタンを押した時点で、誰が押したかを Discord が教えてくれるので、**パスワードの入力は要りません**。

```
QR を読む → Discord のアプリでチャンネルが開く → 「診断を始める」を押す
→ 自分にだけ見える返事の「診断へ進む」を押す → 名前とアイコンが入った状態で診断が始まる
```

### 準備（最初に1回）
1. https://discord.com/developers/applications でアプリを開き、**General Information** の **Interactions Endpoint URL** に次を入れて保存する
   - `https://rex-responsebattle.shiomizu.workers.dev/api/discord/interactions`
   - 保存のときに Discord が確かめに来る。「検証できませんでした」と出たら、公開先に `DISCORD_PUBLIC_KEY` が入っているか確認する（`wrangler.jsonc`）
2. コマンドを Discord に登録する（何回やっても同じ結果になる）
   ```bash
   curl -X POST https://rex-responsebattle.shiomizu.workers.dev/api/discord/setup
   ```
3. アプリをサーバーに追加する。次の URL を開いて、追加先のサーバーを選ぶ（**「サーバー管理」の権限が必要**）
   - `https://discord.com/oauth2/authorize?client_id=アプリのID&scope=applications.commands`
   - 追加されるのはコマンドだけ。bot がメンバーとして入ることはない
4. Discord の、参加者が全員見られるチャンネルで `/タイプ診断` と打つ（コードは空のまま）
   - そのチャンネルに「診断を始める」ボタンが出て、そこが入口として覚えられる
   - **これ以降、PC の待機画面（`/host`）の QR は、いつ開いても、そのチャンネルを開くものになる**
   - 入口のチャンネルを変えたいときは、変えたいチャンネルでもう一度 `/タイプ診断` と打つ

### 当日の使い方（司会の人）
1. PC で `/host` を開く。QR は、最初から Discord のチャンネルを開くものになっている
2. 参加者は、QR を読んで、チャンネルの「診断を始める」ボタンを押す

ボタンを押した人は、**そのとき受付中の、いちばん新しい部屋**に入ります。
- **当日は、`/host` を開くのは司会の PC だけにする。** ほかの人が `/host` を開くと、新しい部屋ができて、参加者がそちらに入ってしまう
- 次の回を始めるときは、司会の PC で `/host` を開き直すだけでよい（ボタンは同じものを使い回せる）
- 部屋を同時にいくつも開きたいとき（開発中に何人かで試す など）は、`/タイプ診断 コード:部屋コード` と打つ。その部屋だけの入口のボタンが出て、その部屋の QR だけが、そのチャンネルを開くものになる

- コマンドを使えるのは、最初は「サーバー管理」の権限がある人だけ。変えるときは、サーバー設定 →「連携サービス」→ アプリの「管理」
- ボタンのメッセージは、そのチャンネルを見られる全員に見える。会場の人だけが見られるチャンネルに出す
- 「診断へ進む」のリンクは 10 分で切れる。切れたら、もう一度「診断を始める」を押す
- Discord に出す文言には、レスバだと分かる言葉を入れていない（`lib/discordRules.ts`。テストでも確かめている）

## 画面から使う

ログインしている人の名前とアイコンは、`lib/authClient.ts` の `fetchMe()` で取れます（使い方はファイルの先頭に書いてあります）。

## 困ったとき

| 状況 | どうする |
|---|---|
| Discord の画面に「無効な OAuth2 redirect_uri」と出る | 手順 1-4 の Redirects に、いま開いている URL のもの（`…/api/auth/discord/callback`）が登録されているか確認する。`npm run dev` のポートが 3000 以外のときは、そのポートのものも追加する |
| 「Discord のログインができませんでした」と出る | 許可の画面でキャンセルしたか、Client Secret が違います。Cloudflare に登録した値を確認する |
| ログインをやめたい | `wrangler.jsonc` の `DISCORD_CLIENT_ID` を消して公開し直すと、ログインなしに戻ります |
