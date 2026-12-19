// このファイルは何をするか：
// スマホで「Discord でログインする」を押したときに、Discord の「アプリ」を開くためのリンクを作る（計算だけ）。
//
// なぜ要るか：
//   ふつうのログイン用のリンク（https://discord.com/oauth2/authorize?...）は、iPhone ではアプリで開かず、
//   ブラウザの中で開いてメールアドレスとパスワードを聞かれる（Discord 側の設定。こちらでは変えられない）。
//   アプリ専用のリンク（discord:// で始まる）なら、Discord のアプリの「認証」画面が直接開く。
//   アプリにはもうログインしているので、「認証」を押すだけで済む。
//
// 注意：discord:// のリンクでログインできることは、Discord の公式の説明には書かれていない
//   （実機で動くことは、ほかのプロジェクトが報告している）。Discord のアプリが変わると動かなくなるかもしれないので、
//   画面には必ず「ブラウザでログインする」リンクも出しておくこと。

/** リンクを開く端末の種類。iphone / android はアプリを開く。other（PC など）はふつうのリンクのまま */
export type PhoneKind = "iphone" | "android" | "other";

/** ブラウザの名乗り（userAgent）から、端末の種類を見分ける */
export function phoneKind(userAgent: string): PhoneKind {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return "other";
}

/** ログイン用のリンクの「?」より後ろを、アプリ用に直す */
function appQuery(webUrl: string): string {
  const query = new URL(webUrl).searchParams;
  // アプリでは、必ず「認証」の画面を出す。
  // ブラウザ用の prompt=none（前に許可した人は画面を飛ばす）のままだと、iPhone のアプリで止まってしまうという報告がある
  query.set("prompt", "consent");
  return query.toString();
}

/** iPhone で Discord のアプリを開くリンク */
export function discordAppUrl(webUrl: string): string {
  return `discord://-/oauth2/authorize?${appQuery(webUrl)}`;
}

/**
 * Android で Discord のアプリを開くリンク。
 * アプリが入っていなければ、ブラウザ用のリンク（webUrl）が開く（Android のブラウザの仕組み）。
 */
export function discordAndroidUrl(webUrl: string): string {
  const fallback = encodeURIComponent(webUrl);
  return `intent://-/oauth2/authorize?${appQuery(webUrl)}#Intent;scheme=discord;package=com.discord;S.browser_fallback_url=${fallback};end`;
}

/** 端末に合わせた、アプリを開くリンク。アプリを開かない端末（PC など）では null */
export function discordAppLink(webUrl: string, userAgent: string): string | null {
  const kind = phoneKind(userAgent);
  if (kind === "iphone") return discordAppUrl(webUrl);
  if (kind === "android") return discordAndroidUrl(webUrl);
  return null;
}
