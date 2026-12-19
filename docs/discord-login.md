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

## 画面から使う

ログインしている人の名前とアイコンは、`lib/authClient.ts` の `fetchMe()` で取れます（使い方はファイルの先頭に書いてあります）。

## 困ったとき

| 状況 | どうする |
|---|---|
| Discord の画面に「無効な OAuth2 redirect_uri」と出る | 手順 1-4 の Redirects に、いま開いている URL のもの（`…/api/auth/discord/callback`）が登録されているか確認する。`npm run dev` のポートが 3000 以外のときは、そのポートのものも追加する |
| 「Discord のログインができませんでした」と出る | 許可の画面でキャンセルしたか、Client Secret が違います。Cloudflare に登録した値を確認する |
| ログインをやめたい | `wrangler.jsonc` の `DISCORD_CLIENT_ID` を消して公開し直すと、ログインなしに戻ります |
