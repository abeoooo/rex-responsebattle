# Vercel の設定手順（Issue #8）

このファイルは何をするか：Vercel（アプリを公開するサービス）にこのリポジトリをつなぎ、
「本番のURL」と「PRごとのお試しURL」を出すまでの手順をまとめる。

2026-12-18 時点の Vercel 公式ドキュメントで確認した内容です。画面の文言は変わっていることがあります。

## できあがりの形

| | URL | 元になるブランチ | AI |
|---|---|---|---|
| **本番**（Production） | 決まったURLが1つ。QRコードにするのはこれ | `main` | 本物の Claude（`USE_MOCK=false`） |
| **お試し**（Preview） | PR やブランチごとに別のURL | `main` 以外すべて | ダミー（`USE_MOCK=true`） |

お試しのほうをダミーにするのは、PR を出すたびに API の料金がかからないようにするためです。
お試しURLは誰でも開けるようにするので、APIキーも置きません。

## 誰がやるか

**リポジトリの持ち主（abeoooo さん）の GitHub アカウントでやるのが確実です。**
Vercel は GitHub のリポジトリにつなぐとき、持ち主の許可（Vercel の GitHub アプリを入れること）が必要になるためです。
持ち主以外がやる場合は、手順 1 で持ち主に許可を出してもらってください。

無料の Hobby プランで足ります。

## 手順

### 1. リポジトリを読み込む
1. https://vercel.com を開き、**Continue with GitHub** でログインする
2. **Add New… → Project** を押す
3. 一覧から `rex-responsebattle` を選んで **Import** を押す
   - 一覧に出ないときは **Adjust GitHub App Permissions** を押し、このリポジトリへのアクセスを許可する

### 2. 環境変数を入れる
Import の画面にある **Environment Variables** に、次の3つを入れます。
右側で「どの環境で使うか」を選べるので、表の通りにチェックを付けます。

| 名前 | 値 | 使う環境 |
|---|---|---|
| `ANTHROPIC_API_KEY` | 本物の API キー | **Production だけ** |
| `USE_MOCK` | `false` | **Production だけ** |
| `USE_MOCK` | `true` | **Preview だけ** |

Import の画面で環境を選べないときは、いったん全部の環境に入れて Deploy し、
あとで **Settings → Environment Variables** から直します。

### 3. Deploy を押す
1〜2分で公開されます。Framework は自動で Next.js になるので、ほかの設定は触りません。

### 4. 本番のブランチを確認する
**Settings → Environments → Production** を開き、Branch が `main` になっていることを確認します。
このリポジトリには `main` があるので、何もしなくても `main` になっているはずです。

> ⚠️ 本番のURLに出るのは `main` の内容です。`develop` にマージしただけでは本番は変わりません。
> 本番を更新したいときは、`develop` から `main` への PR を出してマージします。

### 5. お試しURLをログインなしで開けるようにする（大事）
最初の状態では、お試しURLは **Vercel にログインした人しか開けません**。
このままだと、チームのメンバーがスマホで開けません。

1. **Settings → Deployment Protection** を開く
2. **Vercel Authentication** をオフにして **Save** を押す

オフにすると、お試しURLは URL を知っている人なら誰でも開けるようになります。
手順 2 の通りにしていれば、お試しのほうは API キーを持たずダミーで動くので、料金はかかりません。

### 6. 動くか確かめる
- [ ] 本番のURLをスマホで開き、診断 → バトル → 勝敗まで通しで動く（本物の AI が返事をする）
- [ ] 適当な PR を出すと、PR の画面に Vercel からお試しURLのコメントが付く
- [ ] お試しURLを、Vercel にログインしていないスマホで開ける
- [ ] 本番のURLの QR コードを作って、チームに共有する
      （Chrome なら、アドレスバー右の共有ボタン →「QR コードを作成」）

## 困ったとき

| 状況 | どうする |
|---|---|
| 環境変数を変えたのに反映されない | 環境変数は、変えたあとの新しいデプロイから効きます。**Deployments** の一覧で「…」→ **Redeploy** を押す |
| お試しURLを開くとログイン画面が出る | 手順 5 がまだです |
| バトルが「生成に失敗しました」になる | Production の `ANTHROPIC_API_KEY` が正しいか確認する。**Logs** にエラーの中身が出ます |
| バトルが途中で止まる（タイムアウト） | `/api/battle` は最大60秒まで待つ設定です（`maxDuration = 60`）。Logs で何秒かかっているかを見て、経験者に相談する |
| PR にお試しURLが付かない | PR を出した人の変更が Vercel に止められていることがあります。PR の画面に出る Vercel のメッセージを読んで、持ち主に相談する |

## 注意：API の料金

本番のURLを知っている人は、誰でも本物の AI を呼べます。1回のバトルごとに料金がかかります。
- QR コードは、発表の場やチーム内だけで共有する
- Claude Console（https://console.anthropic.com）で、月の利用上限を低めに設定しておく
- 発表が終わったら、Production の `USE_MOCK` を `true` に戻すか、API キーを消す
